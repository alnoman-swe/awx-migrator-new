import { RowError, type EntityDef, type ImportContext, type IndexedRow, type RowResult } from "@/lib/types";
import { clientsFields, clientsInfo, clientsValidateRow } from "./fields/clients";
import { findOrCreateSource, findOrCreateTag } from "./lookups";
import { cell, cellBool, cellDate, definedOnly, findClientId, normalizePhone, pick } from "./resolve";

async function existingClient(ctx: ImportContext, row: IndexedRow) {
  const d = row.data;
  const email = cell(d, "email");
  const phone = cell(d, "mobile");
  // Without email/phone the name is the only key left; otherwise a re-import (or lost id map) duplicates every such client.
  const name = email || phone ? null : [cell(d, "firstName") ?? cell(d, "customerCompany"), cell(d, "lastName")].filter(Boolean).join(" ");
  const id = await findClientId(ctx, { legacyId: cell(d, "legacyId"), email, phone, name });
  if (id === null) return null;
  return ctx.tx.client.findFirst({ where: { id, companyId: ctx.companyId } });
}

async function ensureFleet(ctx: ImportContext, client: { id: number; firstName: string; lastName: string | null }) {
  const has = await ctx.tx.fleet.findUnique({ where: { clientId: client.id }, select: { id: true } });
  if (has) return;
  const fleet = await ctx.tx.fleet.create({
    data: {
      clientId: client.id,
      fleetName: `${client.firstName} ${client.lastName ?? ""}`.trim(),
      contactName: client.firstName,
    },
  });
  ctx.journal.created("Fleet", fleet.id);
}

async function importRow(ctx: ImportContext, row: IndexedRow): Promise<RowResult> {
  const d = row.data;
  const company = cell(d, "customerCompany");
  const data = {
    firstName: cell(d, "firstName") ?? company,
    lastName: cell(d, "lastName"),
    email: cell(d, "email"),
    mobile: normalizePhone(cell(d, "mobile")),
    countryCode: cell(d, "countryCode")?.toUpperCase() ?? null,
    address: cell(d, "address"),
    city: cell(d, "city"),
    state: cell(d, "state"),
    zip: cell(d, "zip"),
    customerCompany: company,
    isFleet: cellBool(d, "isFleet") ?? null,
    notes: cell(d, "notes"),
    createdAt: cellDate(d, "createdAt") ?? null,
  };
  const legacyId = cell(d, "legacyId");
  const done = (status: RowResult["status"], id: number): RowResult => {
    if (legacyId) ctx.idMap.set("clients", legacyId, id);
    return { index: row.index, status, id };
  };

  const existing = ctx.strategy === "create" ? null : await existingClient(ctx, row);
  if (existing && ctx.strategy === "skip") {
    return { ...done("skipped", existing.id), message: `Matches existing client #${existing.id}` };
  }
  const lookups = {
    sourceId: await findOrCreateSource(ctx, cell(d, "source")),
    tagId: await findOrCreateTag(ctx, cell(d, "tag"), "CLIENT"),
  };
  if (existing) {
    const changes = definedOnly({ ...data, ...lookups });
    ctx.journal.updated("Client", existing.id, pick(existing, Object.keys(changes)));
    const updated = await ctx.tx.client.update({ where: { id: existing.id }, data: changes });
    if (updated.isFleet) await ensureFleet(ctx, updated);
    return done("updated", existing.id);
  }

  if (!data.firstName) throw new RowError(row.index, "First name (or company) is required", "firstName");
  const client = await ctx.tx.client.create({
    data: {
      ...definedOnly({ ...data, ...lookups }),
      firstName: data.firstName,
      countryCode: data.countryCode ?? "US",
      isFleet: data.isFleet ?? false,
      isSalesAgent: true,
      companyId: ctx.companyId,
    },
  });
  ctx.journal.created("Client", client.id);
  const track = await ctx.tx.clientConversationTrack.create({
    data: { clientId: client.id, emailLastMessage: "", smsLastMessage: "" },
  });
  ctx.journal.created("ClientConversationTrack", track.id);
  if (client.isFleet) await ensureFleet(ctx, client);
  return done("created", client.id);
}

export async function importClients(ctx: ImportContext, rows: IndexedRow[]): Promise<RowResult[]> {
  const out: RowResult[] = [];
  for (const row of rows) out.push(await importRow(ctx, row));
  return out;
}

export const clientsEntity: EntityDef = {
  ...clientsInfo,
  fields: clientsFields,
  validateRow: clientsValidateRow,
  importBatch: importClients,
};
