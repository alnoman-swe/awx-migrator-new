import type { EntityDef, ImportContext, IndexedRow, RowResult } from "@/lib/types";
import { RowError } from "@/lib/types";
import { splitName } from "@/lib/transform";
import { leadsFields, leadsInfo, leadsValidateRow } from "./fields/leads";
import { findColumn, findOrCreateTag } from "./lookups";
import { cell, cellDate, definedOnly, digitsOnly, findClientId, normalizePhone, pick, resolveClientOptional } from "./resolve";

async function existingLead(ctx: ImportContext, legacyId: string | null, email: string | null, phone: string | null, createdAt?: Date) {
  const mapped = legacyId ? ctx.idMap.get("leads", legacyId) : undefined;
  if (mapped !== undefined) {
    const l = await ctx.tx.lead.findFirst({ where: { id: Number(mapped), companyId: ctx.companyId } });
    if (l) return l;
  }
  const last10 = digitsOnly(phone).slice(-10);
  const or = [
    ...(email ? [{ clientEmail: { equals: email, mode: "insensitive" as const } }] : []),
    ...(last10.length >= 7 ? [{ clientPhone: { endsWith: last10 } }] : []),
  ];
  if (!or.length) return null;
  return ctx.tx.lead.findFirst({
    where: { companyId: ctx.companyId, OR: or, ...(createdAt ? { createdAt } : {}) },
    orderBy: { id: "asc" },
  });
}

async function linkClient(ctx: ImportContext, row: IndexedRow, leadId: number, name: string, email: string | null, phone: string | null) {
  const ref = cell(row.data, "clientRef");
  if (ref) return resolveClientOptional(ctx, { legacyId: ref }, row.index, "clientRef");
  const found = await findClientId(ctx, { email, phone });
  if (found !== null) return found;
  const { first, last } = splitName(name);
  const client = await ctx.tx.client.create({
    data: {
      firstName: first || name,
      lastName: last || null,
      email,
      mobile: phone,
      countryCode: cell(row.data, "countryCode")?.toUpperCase() ?? "US",
      companyId: ctx.companyId,
      leadId,
      isSalesAgent: true,
    },
  });
  ctx.journal.created("Client", client.id);
  const track = await ctx.tx.clientConversationTrack.create({
    data: { clientId: client.id, emailLastMessage: "", smsLastMessage: "" },
  });
  ctx.journal.created("ClientConversationTrack", track.id);
  return client.id;
}

async function addTags(ctx: ImportContext, leadId: number, tags: string | null) {
  const names = (tags ?? "").split(/[,;|]/).map((t) => t.trim()).filter(Boolean);
  for (const n of names) {
    const tagId = await findOrCreateTag(ctx, n, "SALES");
    if (!tagId) continue;
    const has = await ctx.tx.leadTags.findFirst({ where: { leadId, tagId }, select: { id: true } });
    if (has) continue;
    const lt = await ctx.tx.leadTags.create({ data: { leadId, tagId } });
    ctx.journal.created("LeadTags", lt.id);
  }
}

async function importRow(ctx: ImportContext, row: IndexedRow): Promise<RowResult> {
  const d = row.data;
  const rawName = cell(d, "clientName");
  const clientName = rawName?.includes(",") ? Object.values(splitName(rawName)).join(" ").trim() : rawName;
  if (!clientName) throw new RowError(row.index, "Client name is required", "clientName");
  const createdAt = cellDate(d, "createdAt");
  const data = {
    clientName,
    clientEmail: cell(d, "clientEmail"),
    clientPhone: normalizePhone(cell(d, "clientPhone")),
    countryCode: cell(d, "countryCode")?.toUpperCase() ?? null,
    vehicleInfo: cell(d, "vehicleInfo"),
    services: cell(d, "services"),
    source: cell(d, "source"),
    comments: cell(d, "comments"),
    createdAt: createdAt ?? null,
  };
  const legacyId = cell(d, "legacyId");
  const done = (status: RowResult["status"], id: number, message?: string): RowResult => {
    if (legacyId) ctx.idMap.set("leads", legacyId, id);
    return { index: row.index, status, id, message };
  };

  const existing =
    ctx.strategy === "create" ? null : await existingLead(ctx, legacyId, data.clientEmail, data.clientPhone, createdAt);
  if (existing && ctx.strategy === "skip") return done("skipped", existing.id, `Matches existing lead #${existing.id}`);
  const columnTitle = cell(d, "column");
  const columnId = await findColumn(ctx, columnTitle, "sales");
  if (columnTitle && !columnId) throw new RowError(row.index, "Company has no sales pipeline columns", "column");
  const placed = columnTitle && columnId ? await ctx.tx.column.findUnique({ where: { id: columnId }, select: { title: true } }) : null;
  const note = placed && placed.title.toLowerCase() !== columnTitle!.toLowerCase() ? `Column "${columnTitle}" not found; placed in "${placed.title}"` : undefined;

  if (existing) {
    const changes = definedOnly({ ...data, ...(columnTitle ? { columnId } : {}) });
    ctx.journal.updated("Lead", existing.id, pick(existing, Object.keys(changes)));
    await ctx.tx.lead.update({ where: { id: existing.id }, data: changes });
    await addTags(ctx, existing.id, cell(d, "tags"));
    return done("updated", existing.id, note);
  }

  const lead = await ctx.tx.lead.create({
    data: {
      ...definedOnly(data),
      clientName,
      vehicleInfo: data.vehicleInfo ?? "",
      services: data.services ?? "",
      source: data.source ?? "Import",
      countryCode: data.countryCode ?? "US",
      columnId,
      companyId: ctx.companyId,
    },
  });
  ctx.journal.created("Lead", lead.id);
  const clientId = await linkClient(ctx, row, lead.id, clientName, data.clientEmail, data.clientPhone);
  if (clientId) await ctx.tx.lead.update({ where: { id: lead.id }, data: { clientId } });
  await addTags(ctx, lead.id, cell(d, "tags"));
  return done("created", lead.id, note);
}

export const leadsEntity: EntityDef = {
  ...leadsInfo,
  fields: leadsFields,
  validateRow: leadsValidateRow,
  async importBatch(ctx, rows) {
    const out: RowResult[] = [];
    for (const row of rows) out.push(await importRow(ctx, row));
    return out;
  },
};
