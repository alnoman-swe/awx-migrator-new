import type { Prisma } from "@prisma/client";
import { RowError, type EntityDef, type EntityKey, type ImportContext, type IndexedRow, type MappedRow, type RowResult } from "@/lib/types";
import { servicesFields, servicesInfo, servicesValidateRow } from "./fields/services";
import { findOrCreateCategory } from "./lookups";

export function cellStr(row: MappedRow, k: string): string | null {
  const v = row[k];
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
}

export function cellNum(row: MappedRow, k: string, index: number): number | null {
  const s = cellStr(row, k);
  if (s === null) return null;
  const n = Number(s.replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n)) throw new RowError(index, `"${s}" is not a number`, k);
  return n;
}

export function cellBool(row: MappedRow, k: string): boolean | null {
  const v = row[k];
  if (typeof v === "boolean") return v;
  const s = cellStr(row, k)?.toLowerCase();
  if (!s) return null;
  return ["true", "yes", "y", "1", "x", "t", "on", "active"].includes(s);
}

export function cellList(row: MappedRow, k: string): string[] {
  return [...new Set((cellStr(row, k) ?? "").split(/[,;|]/).map((s) => s.trim()).filter(Boolean))];
}

export interface CatalogOps<D extends Record<string, unknown>> {
  entity: EntityKey;
  model: string;
  build(ctx: ImportContext, row: IndexedRow): Promise<D>;
  defaults: Partial<D>;
  exists(ctx: ImportContext, id: number): Promise<boolean>;
  findByName(ctx: ImportContext, name: string): Promise<number | null>;
  snapshot(ctx: ImportContext, id: number, keys: string[]): Promise<Record<string, unknown>>;
  create(ctx: ImportContext, data: D): Promise<number>;
  update(ctx: ImportContext, id: number, data: Partial<D>): Promise<void>;
  afterCreate?(ctx: ImportContext, id: number, row: IndexedRow): Promise<void>;
}

async function findExisting<D extends Record<string, unknown>>(
  ctx: ImportContext,
  ops: CatalogOps<D>,
  legacyId: string | null,
  name: string,
): Promise<number | null> {
  const mapped = legacyId ? ctx.idMap.get(ops.entity, legacyId) : undefined;
  if (mapped !== undefined && (await ops.exists(ctx, Number(mapped)))) return Number(mapped);
  return ops.findByName(ctx, name);
}

export async function importCatalog<D extends Record<string, unknown>>(
  ctx: ImportContext,
  rows: IndexedRow[],
  ops: CatalogOps<D>,
): Promise<RowResult[]> {
  const results: RowResult[] = [];
  for (const row of rows) {
    const name = cellStr(row.data, "name");
    if (!name) throw new RowError(row.index, "Name is required", "name");
    const legacyId = cellStr(row.data, "legacyId");
    const existing = ctx.strategy === "create" ? null : await findExisting(ctx, ops, legacyId, name);
    let id: number;
    let status: RowResult["status"];
    if (existing !== null && ctx.strategy === "skip") {
      id = existing;
      status = "skipped";
    } else if (existing !== null) {
      const data = Object.fromEntries(
        Object.entries(await ops.build(ctx, row)).filter(([, v]) => v !== null && v !== undefined),
      ) as Partial<D>;
      ctx.journal.updated(ops.model, existing, await ops.snapshot(ctx, existing, Object.keys(data)));
      await ops.update(ctx, existing, data);
      id = existing;
      status = "updated";
    } else {
      const built = await ops.build(ctx, row);
      const data = { ...built } as D;
      for (const [k, v] of Object.entries(ops.defaults)) {
        if (data[k] === null || data[k] === undefined) (data as Record<string, unknown>)[k] = v;
      }
      id = await ops.create(ctx, data);
      ctx.journal.created(ops.model, id);
      await ops.afterCreate?.(ctx, id, row);
      status = "created";
    }
    if (legacyId) ctx.idMap.set(ops.entity, legacyId, id);
    results.push({ index: row.index, status, id, message: status === "skipped" ? `Matched existing #${id}` : undefined });
  }
  return results;
}

export function selectKeys(keys: string[]): Record<string, true> {
  return Object.fromEntries(keys.map((k) => [k, true]));
}

type ServiceData = Pick<Prisma.ServiceUncheckedCreateInput, "name" | "description" | "categoryId" | "canned">;

export const servicesEntity: EntityDef = {
  ...servicesInfo,
  fields: servicesFields,
  validateRow: servicesValidateRow,
  importBatch: (ctx, rows) =>
    importCatalog<ServiceData>(ctx, rows, {
      entity: "services",
      model: "Service",
      defaults: { canned: true },
      build: async (c, { data }) => ({
        name: cellStr(data, "name") ?? "",
        description: cellStr(data, "description"),
        categoryId: await findOrCreateCategory(c, cellStr(data, "category")),
        canned: cellBool(data, "canned"),
      }),
      exists: async (c, id) => !!(await c.tx.service.findFirst({ where: { id, companyId: c.companyId }, select: { id: true } })),
      findByName: async (c, name) =>
        (
          await c.tx.service.findFirst({
            where: { companyId: c.companyId, canned: true, name: { equals: name, mode: "insensitive" } },
            select: { id: true },
            orderBy: { id: "asc" },
          })
        )?.id ?? null,
      snapshot: (c, id, keys) => c.tx.service.findUniqueOrThrow({ where: { id }, select: selectKeys(keys) }),
      create: async (c, d) => (await c.tx.service.create({ data: { ...d, companyId: c.companyId }, select: { id: true } })).id,
      update: async (c, id, d) => {
        await c.tx.service.update({ where: { id }, data: d });
      },
    }),
};
