import { Prisma } from "@prisma/client";

// taxLabor only exists on some platform schema versions; write it only when the column is there.
const HAS_TAX_LABOR = "taxLabor" in Prisma.InvoiceScalarFieldEnum;
import { groupRows } from "@/lib/engine/batches";
import { RowError, type EntityDef, type ImportContext, type IndexedRow, type RowResult } from "@/lib/types";
import { invoicesFields, invoicesInfo, invoicesValidateRow, normalizeInvoiceType } from "./fields/invoices";
import { assertMoney, cellDate, computeMoney, findExistingInvoice, legacyTag, newInvoiceId, noonUtc, placeInvoice } from "./invoice-header";
import { cents, createItems, parseLine, type InvoiceLine } from "./invoice-items";
import { findOrCreateStatus } from "./lookups";
import { findClientId, resolveClientOptional, resolveVehicle } from "./resolve";
import { cellNum, cellStr } from "./services";

function typeOf(row: IndexedRow) {
  const t = normalizeInvoiceType(row.data.type);
  if (!t) throw new RowError(row.index, `Unknown type "${row.data.type}" (use Invoice or Estimate)`, "type");
  return t;
}

async function parties(ctx: ImportContext, { data: d, index }: IndexedRow) {
  const ref = { legacyId: cellStr(d, "clientRef"), email: cellStr(d, "clientEmail"), phone: cellStr(d, "clientPhone"), name: cellStr(d, "clientName") };
  const field = ["clientRef", "clientEmail", "clientPhone", "clientName"].find((k) => cellStr(d, k)) ?? "clientRef";
  let clientId = await findClientId(ctx, ref);
  const vehicleId = await resolveVehicle(ctx, { legacyId: cellStr(d, "vehicleRef"), vin: cellStr(d, "vin"), clientId }, index, cellStr(d, "vehicleRef") ? "vehicleRef" : "vin");
  let note: string | undefined;
  if (vehicleId) {
    const v = await ctx.tx.vehicle.findFirst({ where: { id: vehicleId, companyId: ctx.companyId }, select: { clientId: true } });
    if (!clientId) clientId = v?.clientId ?? null;
    else if (v?.clientId && v.clientId !== clientId) note = `Vehicle #${vehicleId} now belongs to client #${v.clientId}; linked to this invoice's client #${clientId} as in the source`;
  }
  // Client given but found neither directly nor via the vehicle: fail with the clear message.
  if (!clientId) await resolveClientOptional(ctx, ref, index, field);
  const touched = [...Object.values(ref), cellStr(d, "vehicleRef"), cellStr(d, "vin")].some(Boolean);
  return { clientId, vehicleId, touched, note };
}

async function createInvoice(ctx: ImportContext, head: IndexedRow, lines: InvoiceLine[], legacy: string) {
  const { data: d, index } = head;
  const money = computeMoney(head, lines);
  const place = await placeInvoice(ctx, typeOf(head), cellStr(d, "column"), index);
  const { clientId, vehicleId, note } = await parties(ctx, head);
  const ymd = cellDate(d, "date", index);
  const createdAt = ymd ? noonUtc(ymd) : new Date();
  const id = await newInvoiceId(ctx, legacy);
  const notes = cellStr(d, "internalNotes");
  await ctx.tx.invoice.create({
    data: {
      id,
      type: place.type,
      companyId: ctx.companyId,
      clientId,
      vehicleId,
      statusId: await findOrCreateStatus(ctx, cellStr(d, "status")),
      columnId: place.columnId,
      isWorkOrder: place.isWorkOrder,
      workOrderCreatedAt: place.isWorkOrder ? createdAt : null,
      convertedAt: createdAt,
      createdAt,
      deliveredAt: place.delivered ? createdAt : null,
      firstDeliveredAt: place.delivered ? createdAt : null,
      completedAt: place.completed ? createdAt : null,
      subtotal: money.subtotal,
      discount: money.discount,
      tax: money.tax,
      ...(HAS_TAX_LABOR ? { taxLabor: money.taxLabor } : {}),
      grandTotal: money.grandTotal,
      deposit: money.deposit,
      totalPayment: money.totalPayment,
      due: money.due,
      profit: money.profit,
      dueDate: cellDate(d, "dueDate", index),
      internalNotes: id === legacy ? notes : [notes, legacyTag(legacy)].filter(Boolean).join("\n"),
      customerNotes: cellStr(d, "customerNotes"),
      terms: cellStr(d, "terms"),
      policy: cellStr(d, "policy"),
    },
  });
  ctx.journal.created("Invoice", id);
  const serviceIndex = await createItems(ctx, id, lines);
  await ctx.tx.invoice.update({ where: { id }, data: { serviceIndex: JSON.stringify(serviceIndex) } });
  if (money.extraDiscount > 0) {
    const disc = await ctx.tx.invoiceDiscount.create({
      data: { invoiceId: id, label: "Discount", type: "FIXED", value: money.extraDiscount, amount: money.extraDiscount },
      select: { id: true },
    });
    ctx.journal.created("InvoiceDiscount", disc.id);
  }
  return { id, warning: [money.warning, note].filter(Boolean).join("; ") || undefined };
}

async function headerPatch(ctx: ImportContext, head: IndexedRow, current: Record<string, unknown>) {
  const { data: d, index } = head;
  const patch: Prisma.InvoiceUncheckedUpdateInput = {};
  const p = await parties(ctx, head);
  if (p.touched) Object.assign(patch, { clientId: p.clientId, vehicleId: p.vehicleId });
  const status = cellStr(d, "status");
  if (status) patch.statusId = await findOrCreateStatus(ctx, status);
  if (cellStr(d, "type") || cellStr(d, "column")) {
    const place = await placeInvoice(ctx, typeOf(head), cellStr(d, "column"), index);
    if (!(current.type === "Invoice" && place.type === "Estimate")) Object.assign(patch, { type: place.type, isWorkOrder: place.isWorkOrder });
    if (cellStr(d, "column")) patch.columnId = place.columnId;
  }
  const ymd = cellDate(d, "date", index);
  if (ymd) patch.createdAt = noonUtc(ymd);
  const dueDate = cellDate(d, "dueDate", index);
  if (dueDate) patch.dueDate = dueDate;
  for (const k of ["internalNotes", "customerNotes", "terms", "policy"] as const) {
    const v = cellStr(d, k);
    if (v) patch[k] = v;
  }
  const num = (k: string) => cellNum(d, k, index);
  const hasPayments = (await ctx.tx.payment.count({ where: { invoiceId: String(current.id), type: { not: "DEPOSIT" } } })) > 0;
  const m = { subtotal: num("subtotal"), discount: num("discount"), tax: num("taxRate"), grandTotal: num("grandTotal"), deposit: num("deposit"), totalPayment: hasPayments ? null : num("paid") };
  assertMoney(m, index);
  for (const [k, v] of Object.entries(m)) if (v !== null) Object.assign(patch, { [k]: v });
  if (m.grandTotal !== null || m.deposit !== null || m.totalPayment !== null) {
    const cur = (k: keyof typeof m) => m[k] ?? Number(current[k] ?? 0);
    patch.due = cents(cur("grandTotal") - cur("deposit") - cur("totalPayment"));
    assertMoney({ due: patch.due }, index);
  }
  return patch;
}

async function updateInvoice(ctx: ImportContext, head: IndexedRow, id: string) {
  const current = (await ctx.tx.invoice.findUniqueOrThrow({ where: { id } })) as unknown as Record<string, unknown>;
  const patch = await headerPatch(ctx, head, current);
  const keys = Object.keys(patch);
  if (!keys.length) return;
  ctx.journal.updated("Invoice", id, Object.fromEntries(keys.map((k) => [k, current[k]])));
  await ctx.tx.invoice.update({ where: { id }, data: patch });
}

async function importGroup(ctx: ImportContext, group: IndexedRow[]): Promise<RowResult[]> {
  const head = group[0];
  const legacy = cellStr(head.data, "legacyId");
  if (!legacy) throw new RowError(head.index, "Invoice number is required", "legacyId");
  const lines = group.map(parseLine).filter((l): l is InvoiceLine => l !== null);
  const existing = ctx.strategy === "create" ? null : await findExistingInvoice(ctx, legacy);
  let status: RowResult["status"];
  let id: string;
  let message: string | undefined;
  if (existing && ctx.strategy === "skip") {
    [id, status, message] = [existing, "skipped", `Matched existing invoice #${existing}`];
  } else if (existing) {
    await updateInvoice(ctx, head, existing);
    [id, status, message] = [existing, "updated", lines.length ? "Header updated; line items left unchanged" : undefined];
  } else {
    const created = await createInvoice(ctx, head, lines, legacy);
    [id, status, message] = [created.id, "created", created.warning];
    if (created.id !== legacy) message = [message, `New id ${created.id}`].filter(Boolean).join("; ");
  }
  ctx.idMap.set("invoices", legacy, id);
  return group.map((r, i) => ({ index: r.index, status, id, message: i === 0 ? message : `Line of invoice #${id}` }));
}

export const invoicesEntity: EntityDef = {
  ...invoicesInfo,
  fields: invoicesFields,
  validateRow: invoicesValidateRow,
  async importBatch(ctx, rows) {
    const results: RowResult[] = [];
    for (const group of groupRows(rows, "legacyId")) results.push(...(await importGroup(ctx, group)));
    return results;
  },
};
