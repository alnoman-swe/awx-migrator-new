import type { PrismaClient } from "@prisma/client";
import { nanoid } from "nanoid";
import { db } from "@/lib/db";
import { validateRows } from "@/lib/validate";
import type {
  DuplicateStrategy,
  EntityDef,
  EntityKey,
  ErrorPolicy,
  IndexedRow,
  ProgressEvent,
  RowResult,
  RunRecord,
} from "@/lib/types";
import { applyIds, type AttemptEnv, type BatchBuffer } from "./attempt";
import { makeBatches } from "./batches";
import { FatalError, processBatch } from "./process";
import { loadIdMap, saveRun, updateIdMap, type IdMapChange, type StoredRun } from "./store";

export interface RunOptions {
  entity: EntityKey;
  companyId: number;
  strategy: DuplicateStrategy;
  policy: ErrorPolicy;
  rows: IndexedRow[];
  dryRun: boolean;
  fileName: string;
  onEvent?: (e: ProgressEvent) => void;
  batchSize?: number;
  /** Test hooks. */
  def?: EntityDef;
  client?: PrismaClient;
}

export interface RunSummary {
  runId?: string;
  counts: RunRecord["counts"];
  results: RowResult[];
  status: RunRecord["status"];
  fatal?: string;
}

const locks = new Set<string>();

export function countResults(results: RowResult[]): RunRecord["counts"] {
  const c = { created: 0, updated: 0, skipped: 0, error: 0 };
  for (const r of results) c[r.status]++;
  return c;
}

function preValidate(def: EntityDef, rows: IndexedRow[]): { good: IndexedRow[]; bad: RowResult[] } {
  const { importBatch: _i, validateRow, ...meta } = def;
  const byRow = new Map<number, { field: string; message: string }[]>();
  for (const e of validateRows(meta, rows, validateRow)) {
    if (e.severity !== "error") continue;
    byRow.set(e.row, [...(byRow.get(e.row) ?? []), e]);
  }
  const bad: RowResult[] = [...byRow].map(([index, errs]) => ({
    index,
    status: "error",
    field: errs[0].field,
    message: errs.map((e) => `${e.field}: ${e.message}`).join("; "),
  }));
  return { good: rows.filter((r) => !byRow.has(r.index)), bad };
}

export async function runImport(opts: RunOptions): Promise<RunSummary> {
  const emit = (e: ProgressEvent) => opts.onEvent?.(e);
  const client = opts.client ?? db;
  const def = opts.def ?? (await import("@/lib/entities")).ENTITIES[opts.entity];
  const lockKey = `${opts.companyId}:${opts.entity}`;
  const results: RowResult[] = [];
  const fail = (message: string, status: RunRecord["status"] = "failed"): RunSummary => {
    emit({ type: "fatal", message });
    return { counts: countResults(results), results, status, fatal: message };
  };

  if (!def) return fail(`Unknown entity "${opts.entity}"`);
  const company = await client.company.findUnique({ where: { id: opts.companyId }, select: { id: true } });
  if (!company) return fail(`Company ${opts.companyId} does not exist`);
  if (!opts.dryRun && locks.has(lockKey)) {
    return fail(`Another ${opts.entity} import is already running for company ${opts.companyId}`);
  }
  if (!opts.dryRun) locks.add(lockKey);

  let run: StoredRun | undefined;
  try {
    const total = opts.rows.length;
    const { good, bad } = preValidate(def, opts.rows);
    results.push(...bad);
    if (bad.length) emit({ type: "rows", results: bad });
    let done = bad.length;
    emit({ type: "progress", done, total });

    const env: AttemptEnv = {
      client,
      def,
      companyId: opts.companyId,
      strategy: opts.strategy,
      dryRun: opts.dryRun,
      idMap: await loadIdMap(opts.companyId),
    };

    if (!opts.dryRun) {
      run = {
        id: `${new Date().toISOString().slice(0, 10)}-${opts.entity}-${nanoid(8)}`.replace(/[^A-Za-z0-9-]/g, ""),
        entity: opts.entity,
        companyId: opts.companyId,
        fileName: opts.fileName,
        startedAt: new Date().toISOString(),
        status: "running",
        strategy: opts.strategy,
        policy: opts.policy,
        counts: countResults(results),
        errors: [...bad],
        journal: [],
        idMapChanges: [],
      };
      await saveRun(run);
    }
    const stored = run;

    const onCommit = async (buffer: BatchBuffer) => {
      if (stored) {
        const changes: IdMapChange[] = [];
        for (const [entity, legacy, id] of buffer.ids.values()) {
          const prev = env.idMap[entity]?.[legacy] ?? null;
          if (prev !== id) changes.push([entity, legacy, id, prev]);
        }
        stored.journal.push(...buffer.journal);
        stored.idMapChanges!.push(...changes);
        await saveRun(stored);
        await updateIdMap(opts.companyId, (m) => applyIds(m, buffer));
      }
      applyIds(env.idMap, buffer);
    };

    // ponytail: dry runs always use skip-bad-rows so every error is reported in one pass
    const policy = opts.dryRun ? "skip-bad-rows" : opts.policy;
    let halted = false;
    for (const batch of makeBatches(good, opts.batchSize ?? 200, def.groupBy)) {
      const r = await processBatch(env, batch, { policy, groupBy: def.groupBy, onCommit });
      results.push(...r.results);
      done += batch.length;
      emit({ type: "rows", results: r.results });
      emit({ type: "progress", done, total });
      if (stored) {
        stored.counts = countResults(results);
        stored.errors.push(...r.results.filter((x) => x.status === "error"));
        await saveRun(stored);
      }
      if (r.halted) {
        halted = true;
        break;
      }
    }

    const counts = countResults(results);
    const status = halted || (policy === "stop" && counts.error > 0) ? "failed" : "completed";
    if (stored) {
      Object.assign(stored, { status, counts, finishedAt: new Date().toISOString() });
      await saveRun(stored);
    }
    emit({ type: "done", runId: stored?.id, counts });
    return { runId: stored?.id, counts, results, status };
  } catch (e) {
    const message = e instanceof FatalError || e instanceof Error ? e.message : String(e);
    if (run) {
      Object.assign(run, { status: "failed", counts: countResults(results), finishedAt: new Date().toISOString() });
      (run.notes ??= []).push(message);
      await saveRun(run).catch(() => undefined);
    }
    return { ...fail(message), runId: run?.id };
  } finally {
    if (!opts.dryRun) locks.delete(lockKey);
  }
}
