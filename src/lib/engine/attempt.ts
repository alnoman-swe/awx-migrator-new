import { readFileSync } from "node:fs";
import path from "node:path";
import { Prisma, type PrismaClient } from "@prisma/client";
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

/** A write escaped the selected company. Always fatal: it means a bug, never bad data. */
export class CompanyScopeError extends Error {}

const MODELS = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m]));
const scoped = (model: string) => !!MODELS.get(model)?.fields.some((f) => f.name === "companyId");
// Prisma 7's runtime dmmf no longer carries relationFromFields/relationToFields, so read the
// single-column `fields: [x], references: [id]` relations from the synced schema file instead.
let RELATIONS: Map<string, { fk: string; target: string }[]> | undefined;
const relations = (model: string) => {
  if (!RELATIONS) {
    RELATIONS = new Map();
    const schema = readFileSync(path.join(process.cwd(), "prisma", "schema.prisma"), "utf8");
    for (const [, name, body] of schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
      const rels = [...body.matchAll(/^\s*\w+\s+(\w+)\??\s+@relation\([^)]*fields:\s*\[(\w+)\][^)]*references:\s*\[id\]/gm)];
      RELATIONS.set(name, rels.map(([, target, fk]) => ({ fk, target })));
    }
  }
  return RELATIONS.get(model) ?? [];
};

type Row = Record<string, unknown> & { id: string | number };
type FindMany = (args: { where: { id: { in: (string | number)[] } }; select: Record<string, true> }) => Promise<Row[]>;

/**
 * Single point of company validation. Every row this batch created or updated, in any table, must:
 *  - carry companyId === selected company, or (child tables without companyId) link to a parent that does;
 *  - have every relation point at a row that exists and, where that row is company-scoped, belongs to the same company.
 * Unscoped parents are walked until a company-scoped row is reached. Runs inside the transaction, so a throw saves nothing.
 */
export async function assertCompanyScope(tx: Prisma.TransactionClient, companyId: number, journal: JournalEntry[]) {
  const fail = (msg: string): never => {
    throw new CompanyScopeError(`Company guard stopped the import: ${msg}. Nothing from this batch was saved.`);
  };
  const seen = new Set<string>();
  let queue = journal.map((e) => ({ model: e.model, id: e.id, written: true }));
  while (queue.length) {
    const byModel = new Map<string, Map<string | number, boolean>>();
    for (const q of queue) {
      const key = `${q.model}\u0000${q.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!byModel.has(q.model)) byModel.set(q.model, new Map());
      byModel.get(q.model)!.set(q.id, q.written);
    }
    queue = [];
    for (const [model, ids] of byModel) {
      const findMany = (tx as unknown as Record<string, { findMany?: FindMany } | undefined>)[model.charAt(0).toLowerCase() + model.slice(1)]?.findMany;
      if (!findMany) fail(`unknown table ${model}`);
      const own = scoped(model);
      const rels = relations(model);
      const select = { id: true, ...(own ? { companyId: true } : {}), ...Object.fromEntries(rels.map((r) => [r.fk, true])) } as Record<string, true>;
      const rows = await findMany!({ where: { id: { in: [...ids.keys()] } }, select });
      const found = new Set(rows.map((r) => String(r.id)));
      for (const id of ids.keys()) if (!found.has(String(id))) fail(`${model} #${id} does not exist (broken relation)`);
      for (const row of rows) {
        const at = `${model} #${row.id}`;
        if (own && row.companyId !== companyId) fail(`${at} belongs to company ${String(row.companyId)}, not the selected company ${companyId}`);
        const written = ids.get(row.id) ?? ids.get(String(row.id)) ?? false;
        // Rows we wrote, and unscoped parents (which cannot prove their company themselves), get their relations checked.
        if (!written && own) continue;
        let anchored = own;
        for (const { fk, target } of rels) {
          const v = row[fk] as string | number | null | undefined;
          if (v === null || v === undefined) continue;
          if (target === "Company") {
            if (v !== companyId) fail(`${at}.${fk} points to company ${v}, not the selected company ${companyId}`);
            anchored = true;
            continue;
          }
          if (scoped(target)) anchored = true;
          queue.push({ model: target, id: v, written: false });
        }
        if (written && !anchored) fail(`${at} has no companyId and no link to a company-scoped parent`);
      }
    }
  }
}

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
      await assertCompanyScope(tx, env.companyId, buffer.journal);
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
