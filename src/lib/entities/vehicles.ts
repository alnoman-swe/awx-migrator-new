import { RowError, type EntityDef, type ImportContext, type IndexedRow, type RowResult } from "@/lib/types";
import { vehiclesFields, vehiclesInfo, vehiclesValidateRow } from "./fields/vehicles";
import { findOrCreateVehicleColor } from "./lookups";
import { cell, cellDate, definedOnly, pick, resolveClientOptional } from "./resolve";

type Key = { legacyId: string | null; vin: string | null; clientId: number | null; year: number | null; make: string | null; model: string | null };

async function existingVehicle(ctx: ImportContext, k: Key) {
  const mapped = k.legacyId ? ctx.idMap.get("vehicles", k.legacyId) : undefined;
  if (mapped !== undefined) {
    const v = await ctx.tx.vehicle.findFirst({ where: { id: Number(mapped), companyId: ctx.companyId } });
    if (v) return v;
  }
  if (k.vin) {
    return ctx.tx.vehicle.findFirst({
      where: { companyId: ctx.companyId, vin: { equals: k.vin, mode: "insensitive" } },
      orderBy: { id: "asc" },
    });
  }
  if (k.clientId && k.year && k.make && k.model) {
    return ctx.tx.vehicle.findFirst({
      where: {
        companyId: ctx.companyId,
        clientId: k.clientId,
        year: k.year,
        make: { equals: k.make, mode: "insensitive" },
        model: { equals: k.model, mode: "insensitive" },
      },
      orderBy: { id: "asc" },
    });
  }
  return null;
}

function parseYear(v: string | null, index: number): number | null {
  if (!v) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw new RowError(index, `Invalid year "${v}"`, "year");
  return n;
}

async function importRow(ctx: ImportContext, row: IndexedRow): Promise<RowResult> {
  const d = row.data;
  const clientId = await resolveClientOptional(
    ctx,
    { legacyId: cell(d, "clientRef"), email: cell(d, "clientEmail"), phone: cell(d, "clientPhone"), name: cell(d, "clientName") },
    row.index,
    "clientRef",
  );
  const data = {
    year: parseYear(cell(d, "year"), row.index),
    make: cell(d, "make"),
    model: cell(d, "model"),
    submodel: cell(d, "submodel"),
    type: cell(d, "type"),
    transmission: cell(d, "transmission"),
    engineSize: cell(d, "engineSize"),
    license: cell(d, "license")?.toUpperCase() ?? null,
    vin: cell(d, "vin")?.toUpperCase().replace(/\s+/g, "") ?? null,
    notes: cell(d, "notes"),
    clientId,
    createdAt: cellDate(d, "createdAt") ?? null,
  };
  const legacyId = cell(d, "legacyId");
  const done = (status: RowResult["status"], id: number, message?: string): RowResult => {
    if (legacyId) ctx.idMap.set("vehicles", legacyId, id);
    return { index: row.index, status, id, message };
  };

  const existing = ctx.strategy === "create" ? null : await existingVehicle(ctx, { legacyId, ...data });
  if (existing && ctx.strategy === "skip") return done("skipped", existing.id, `Matches existing vehicle #${existing.id}`);
  const colorId = await findOrCreateVehicleColor(ctx, cell(d, "color"));
  if (existing) {
    const changes = definedOnly({ ...data, colorId });
    ctx.journal.updated("Vehicle", existing.id, pick(existing, Object.keys(changes)));
    await ctx.tx.vehicle.update({ where: { id: existing.id }, data: changes });
    return done("updated", existing.id);
  }
  const v = await ctx.tx.vehicle.create({
    data: { ...definedOnly({ ...data, colorId }), companyId: ctx.companyId },
  });
  ctx.journal.created("Vehicle", v.id);
  return done("created", v.id);
}

export const vehiclesEntity: EntityDef = {
  ...vehiclesInfo,
  fields: vehiclesFields,
  validateRow: vehiclesValidateRow,
  async importBatch(ctx, rows) {
    const out: RowResult[] = [];
    for (const row of rows) out.push(await importRow(ctx, row));
    return out;
  },
};
