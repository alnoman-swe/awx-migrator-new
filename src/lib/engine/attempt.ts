import type { PrismaClient } from "@prisma/client";
import type {
  DuplicateStrategy,
  EntityDef,
  EntityKey,
  ImportContext,
  IndexedRow,
  JournalEntry,
  RowResult,
} from "@/lib/types";
import type { IdMapFile, IdValue } from "./store";

export const TX_OPTIONS = { timeout: 120_000, maxWait: 20_000 } as const;

class DryRunRollback extends Error {}

export interface BatchBuffer {
  journal: JournalEntry[];
  ids: Map<string, [EntityKey, string, IdValue]>;
}

export type AttemptResult =
  | { ok: true; results: RowResult[]; buffer: BatchBuffer }
  | { ok: false; error: unknown };

export interface AttemptEnv {
  client: PrismaClient;
  def: EntityDef;
  companyId: number;
  strategy: DuplicateStrategy;
  dryRun: boolean;
  /** Persisted id map plus entries committed (or dry-run committed) earlier in this run. */
  idMap: IdMapFile;
}

/** Runs importBatch in one interactive transaction; rolls back on error and always in dry-run mode. */
export async function attemptBatch(env: AttemptEnv, rows: IndexedRow[]): Promise<AttemptResult> {
  const buffer: BatchBuffer = { journal: [], ids: new Map() };
  let results: RowResult[] = [];
  try {
    await env.client.$transaction(async (tx) => {
      const ctx: ImportContext = {
        tx,
        companyId: env.companyId,
        strategy: env.strategy,
        cache: new Map(),
        idMap: {
          get: (entity, legacyId) =>
            buffer.ids.get(`${entity}\u0000${legacyId}`)?.[2] ?? env.idMap[entity]?.[String(legacyId)],
          set: (entity, legacyId, id) => {
            buffer.ids.set(`${entity}\u0000${legacyId}`, [entity, String(legacyId), id]);
          },
        },
        journal: {
          created: (model, id) => buffer.journal.push({ model, id, op: "create" }),
          updated: (model, id, before) =>
            buffer.journal.push({ model, id, op: "update", before: JSON.parse(JSON.stringify(before)) }),
        },
      };
      results = await env.def.importBatch(ctx, rows);
      if (env.dryRun) throw new DryRunRollback();
    }, TX_OPTIONS);
  } catch (e) {
    if (!(e instanceof DryRunRollback)) return { ok: false, error: e };
  }
  return { ok: true, results, buffer };
}

export function applyIds(idMap: IdMapFile, buffer: BatchBuffer): void {
  for (const [entity, legacy, id] of buffer.ids.values()) (idMap[entity] ??= {})[legacy] = id;
}
