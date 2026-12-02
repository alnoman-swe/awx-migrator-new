import { RowError, type EntityDef, type ImportContext, type IndexedRow, type RowResult } from "@/lib/types";
import { vendorsFields, vendorsInfo } from "./fields/vendors";
import { cell, definedOnly, normalizePhone, pick } from "./resolve";

async function existingVendor(ctx: ImportContext, legacyId: string | null, companyName: string) {
  const mapped = legacyId ? ctx.idMap.get("vendors", legacyId) : undefined;
  if (mapped !== undefined) {
    const v = await ctx.tx.vendor.findFirst({ where: { id: Number(mapped), companyId: ctx.companyId } });
    if (v) return v;
  }
  return ctx.tx.vendor.findFirst({
    where: { companyId: ctx.companyId, companyName: { equals: companyName, mode: "insensitive" } },
    orderBy: { id: "asc" },
  });
}

async function importRow(ctx: ImportContext, row: IndexedRow): Promise<RowResult> {
  const d = row.data;
  const companyName = cell(d, "companyName");
  if (!companyName) throw new RowError(row.index, "Company name is required", "companyName");
  const data = {
    companyName,
    name: cell(d, "name"),
    website: cell(d, "website"),
    email: cell(d, "email"),
    phone: normalizePhone(cell(d, "phone")),
    countryCode: cell(d, "countryCode")?.toUpperCase() ?? null,
    address: cell(d, "address"),
    city: cell(d, "city"),
    state: cell(d, "state"),
    zip: cell(d, "zip"),
    notes: cell(d, "notes"),
  };
  const legacyId = cell(d, "legacyId");
  const done = (status: RowResult["status"], id: number, message?: string): RowResult => {
    if (legacyId) ctx.idMap.set("vendors", legacyId, id);
    return { index: row.index, status, id, message };
  };

  const existing = ctx.strategy === "create" ? null : await existingVendor(ctx, legacyId, companyName);
  if (existing && ctx.strategy === "skip") return done("skipped", existing.id, `Matches existing vendor #${existing.id}`);
  if (existing) {
    const changes = definedOnly(data);
    ctx.journal.updated("Vendor", existing.id, pick(existing, Object.keys(changes)));
    await ctx.tx.vendor.update({ where: { id: existing.id }, data: changes });
    return done("updated", existing.id);
  }
  const v = await ctx.tx.vendor.create({
    data: { ...definedOnly(data), companyName, countryCode: data.countryCode ?? "US", companyId: ctx.companyId },
  });
  ctx.journal.created("Vendor", v.id);
  return done("created", v.id);
}

export const vendorsEntity: EntityDef = {
  ...vendorsInfo,
  fields: vendorsFields,
  async importBatch(ctx, rows) {
    const out: RowResult[] = [];
    for (const row of rows) out.push(await importRow(ctx, row));
    return out;
  },
};
