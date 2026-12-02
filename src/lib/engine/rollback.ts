import { Prisma, type PrismaClient } from "@prisma/client";
import { db } from "@/lib/db";
import { TX_OPTIONS } from "./attempt";
import { translateError } from "./errors";
import { foreignReferences } from "./references";
import { getRun, saveRun, updateIdMap } from "./store";
import type { JournalEntry } from "@/lib/types";

export interface RollbackResult {
  ok: boolean;
  deleted: number;
  restored: number;
  notes: string[];
  error?: string;
}

interface Delegate {
  deleteMany(args: { where: { id: { in: (string | number)[] } } }): Promise<{ count: number }>;
  updateMany(args: { where: { id: string | number }; data: Record<string, unknown> }): Promise<{ count: number }>;
}

const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function restorable(model: string, before: Record<string, unknown>): Record<string, unknown> {
  const fields = Prisma.dmmf.datamodel.models.find((m) => m.name === model)?.fields ?? [];
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(before)) {
    const f = fields.find((x) => x.name === k);
    if (k === "id" || (f && f.kind === "object")) continue;
    data[k] = v === null && f?.type === "Json" ? Prisma.DbNull : v;
  }
  return data;
}

class BlockedError extends Error {
  constructor(public blockers: string[]) {
    super(blockers.join("; "));
  }
}

const CHUNK = 1000;

/**
 * Restores updates, refuses if outside rows depend on created rows, then deletes created rows.
 * `grouped` deletes per model in chunks (fast); the caller retries row-by-row in reverse journal order on an FK error.
 */
async function undo(client: PrismaClient, journal: JournalEntry[], grouped: boolean, progress: { current: string }) {
  const out = { deleted: 0, restored: 0, notes: [] as string[] };
  const reversed = [...journal].reverse();
  const timeout = Math.min(30 * 60_000, TX_OPTIONS.timeout + journal.length * 5);
  await client.$transaction(async (tx) => {
    const delegate = (model: string) => {
      const d = (tx as unknown as Record<string, Delegate | undefined>)[lowerFirst(model)];
      if (!d) throw new Error(`Unknown model ${model} in journal`);
      return d;
    };
    for (const entry of reversed) {
      if (entry.op !== "update" || !entry.before) continue;
      progress.current = `${entry.model} ${entry.id}`;
      const { count } = await delegate(entry.model).updateMany({ where: { id: entry.id }, data: restorable(entry.model, entry.before) });
      if (count) out.restored++;
      else out.notes.push(`${progress.current} no longer exists; its update could not be restored`);
    }
    progress.current = "reference check";
    const blockers = await foreignReferences(tx, journal);
    if (blockers.length) throw new BlockedError(blockers);
    const created = reversed.filter((e) => e.op === "create");
    // grouped: models in reverse order of first appearance, so children go before their parents
    const batches: [string, (string | number)[]][] = [];
    if (!grouped) for (const e of created) batches.push([e.model, [e.id]]);
    else {
      const by = new Map<string, (string | number)[]>();
      for (const e of journal) {
        if (e.op !== "create") continue;
        const list = by.get(e.model);
        if (list) list.push(e.id);
        else by.set(e.model, [e.id]);
      }
      batches.push(...[...by].reverse());
    }
    for (const [model, ids] of batches) {
      for (let i = 0; i < ids.length; i += CHUNK) {
        const chunk = ids.slice(i, i + CHUNK);
        progress.current = chunk.length === 1 ? `${model} ${chunk[0]}` : `${model} (${chunk.length} rows)`;
        out.deleted += (await delegate(model).deleteMany({ where: { id: { in: chunk } } })).count;
      }
    }
    if (out.deleted < created.length) out.notes.push(`${created.length - out.deleted} created row(s) were already gone (removed with their parent row, or deleted after the import)`);
  }, { ...TX_OPTIONS, timeout });
  return out;
}

const active = new Set<string>();

export async function rollbackRun(runId: string, client: PrismaClient = db): Promise<RollbackResult> {
  if (active.has(runId)) return { ok: false, deleted: 0, restored: 0, notes: [], error: "Rollback already in progress" };
  active.add(runId);
  try {
    return await rollback(runId, client);
  } finally {
    active.delete(runId);
  }
}

async function rollback(runId: string, client: PrismaClient): Promise<RollbackResult> {
  const run = await getRun(runId);
  const res: RollbackResult = { ok: false, deleted: 0, restored: 0, notes: [] };
  if (!run) return { ...res, error: `Run ${runId} not found` };
  if (run.status !== "completed" && run.status !== "failed") {
    return { ...res, error: `Run is ${run.status}; only completed or failed runs can be rolled back` };
  }

  const progress = { current: "" };
  try {
    try {
      Object.assign(res, await undo(client, run.journal, true, progress));
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003")) throw e;
      Object.assign(res, await undo(client, run.journal, false, progress));
    }
  } catch (e) {
    if (e instanceof BlockedError) {
      const msg = `Rollback blocked: records created after this import depend on rows it created. Roll back newer runs first, or delete/reassign these records. ${e.blockers.join("; ")}. Nothing was changed.`;
      return { ...res, error: msg };
    }
    const f = translateError(e);
    const hint =
      e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2003"
        ? " It is referenced by records created after the import; delete or reassign those first."
        : "";
    return { ...res, error: `Rollback aborted at ${progress.current}: ${f.message}.${hint} Nothing was changed.` };
  }

  const changes = run.idMapChanges ?? [];
  await updateIdMap(run.companyId, (m) => {
    for (const [entity, legacy, id, prev] of [...changes].reverse()) {
      const map = m[entity];
      if (!map || map[legacy] !== id) continue;
      if (prev === null) delete map[legacy];
      else map[legacy] = prev;
    }
  });
  Object.assign(run, { status: "rolled-back", rolledBackAt: new Date().toISOString() });
  run.notes = [...(run.notes ?? []), ...res.notes];
  await saveRun(run);
  return { ...res, ok: true };
}
