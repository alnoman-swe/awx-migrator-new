import type { Prisma } from "@prisma/client";
import { RowError, type EntityDef, type ImportContext, type IndexedRow, type RowResult } from "@/lib/types";
import { normalizePayment, paymentsFields, paymentsInfo, paymentsValidateRow } from "./fields/payments";
import { assertMoney, cellDate, noonUtc } from "./invoice-header";
import { cents } from "./invoice-items";
import { resolveInvoice } from "./resolve";
import { cellNum, cellStr } from "./services";

const CREATED = "payments:created";
const created = (ctx: ImportContext) => (ctx.cache.get(CREATED) as Set<number> | undefined) ?? new Set<number>();

async function findOrCreateMethod(ctx: ImportContext, name: string | null): Promise<number | null> {
  if (!name) return null;
  const key = `payment-method:${name.toLowerCase()}`;
  const hit = ctx.cache.get(key);
  if (typeof hit === "number") return hit;
  const found = await ctx.tx.paymentMethod.findFirst({
    where: { companyId: ctx.companyId, name: { equals: name, mode: "insensitive" } },
    select: { id: true },
  });
  const id = found?.id ?? (await ctx.tx.paymentMethod.create({ data: { name, companyId: ctx.companyId }, select: { id: true } })).id;
  if (!found) ctx.journal.created("PaymentMethod", id);
  ctx.cache.set(key, id);
  return id;
}

async function findExisting(ctx: ImportContext, legacy: string | null, invoiceId: string, date: Date, amount: number) {
  if (legacy) {
    const mapped = ctx.idMap.get("payments", legacy);
    if (mapped === undefined) return null;
    const p = await ctx.tx.payment.findFirst({ where: { id: Number(mapped), companyId: ctx.companyId }, select: { id: true } });
    return p?.id ?? null;
  }
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const p = await ctx.tx.payment.findFirst({
    where: {
      companyId: ctx.companyId,
      invoiceId,
      amount,
      date: { gte: day, lt: new Date(day.getTime() + 86400000) },
      id: { notIn: [...created(ctx)] },
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  return p?.id ?? null;
}

function subRecord(type: ReturnType<typeof normalizePayment>, row: IndexedRow, amount: number, methodId: number | null) {
  const last4 = (cellStr(row.data, "cardLast4") ?? "").replace(/\D/g, "").slice(-4) || null;
  switch (type.type) {
    case "CARD":
      return { card: { create: { cardType: type.cardType ?? "OTHER", creditCard: last4 } } };
    case "CHECK":
      return { check: { create: { checkNumber: cellStr(row.data, "checkNumber") } } };
    case "CASH":
      return { cash: { create: { receivedCash: amount.toFixed(2) } } };
    default:
      return { other: { create: { paymentMethodId: methodId } } };
  }
}

/** Mirrors newPayment, except totalPayment is recomputed from payment records (replaces an imported "paid" summary). Paying a Pending estimate converts it to an In Progress invoice. */
async function applyToInvoice(ctx: ImportContext, invoiceId: string, amount: number, date: Date, index: number) {
  const inv = await ctx.tx.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    select: { totalPayment: true, due: true, grandTotal: true, deposit: true, type: true, columnId: true, isWorkOrder: true, workOrderCreatedAt: true, deliveredAt: true, column: { select: { title: true } } },
  });
  const prior = await ctx.tx.payment.aggregate({
    where: { invoiceId, type: { not: "DEPOSIT" } },
    _sum: { amount: true, refundedAmount: true },
  });
  const totalPayment = cents(Number(prior._sum.amount ?? 0) - Number(prior._sum.refundedAmount ?? 0) + amount);
  const due = cents(Number(inv.grandTotal ?? 0) - Number(inv.deposit ?? 0) - totalPayment);
  assertMoney({ totalPayment, due }, index);
  const data: Prisma.InvoiceUncheckedUpdateInput = { totalPayment, due };
  if (inv.type === "Estimate") {
    data.type = "Invoice";
    const inProgress =
      inv.column?.title === "Pending"
        ? await ctx.tx.column.findFirst({ where: { companyId: ctx.companyId, type: "shop", title: "In Progress" }, select: { id: true } })
        : null;
    if (inProgress) Object.assign(data, { columnId: inProgress.id, isWorkOrder: true, workOrderCreatedAt: inv.workOrderCreatedAt ?? date, deliveredAt: null });
  }
  const before = inv as Record<string, unknown>;
  ctx.journal.updated("Invoice", invoiceId, Object.fromEntries(Object.keys(data).map((k) => [k, before[k]])));
  await ctx.tx.invoice.update({ where: { id: invoiceId }, data });
  return due;
}

async function importRow(ctx: ImportContext, row: IndexedRow): Promise<RowResult> {
  const { data: d, index } = row;
  const invoiceId = await resolveInvoice(ctx, { legacyId: cellStr(d, "invoiceRef") }, index, "invoiceRef");
  const amount = cellNum(d, "amount", index);
  if (amount === null || amount <= 0) throw new RowError(index, "Amount must be greater than 0", "amount");
  const tip = cellNum(d, "tip", index) ?? 0;
  if (tip < 0) throw new RowError(index, "Tip must not be negative", "tip");
  assertMoney({ amount, tip }, index);
  const inv = await ctx.tx.invoice.findFirstOrThrow({ where: { id: invoiceId, companyId: ctx.companyId }, select: { createdAt: true } });
  const ymd = cellDate(d, "date", index);
  const date = ymd ? noonUtc(ymd) : inv.createdAt;
  const legacy = cellStr(d, "legacyId");
  const notes = cellStr(d, "notes");
  const existing = ctx.strategy === "create" ? null : await findExisting(ctx, legacy, invoiceId, date, amount);
  const remember = (id: number) => legacy && ctx.idMap.set("payments", legacy, id);

  if (existing !== null && ctx.strategy === "skip") {
    remember(existing);
    return { index, status: "skipped", id: existing, message: `Matched existing payment #${existing}` };
  }
  if (existing !== null) {
    const patch = { date, ...(notes ? { notes } : {}), ...(cellStr(d, "tip") ? { tip } : {}) };
    const cur = await ctx.tx.payment.findUniqueOrThrow({ where: { id: existing }, select: { date: true, notes: true, tip: true } });
    ctx.journal.updated("Payment", existing, Object.fromEntries(Object.keys(patch).map((k) => [k, cur[k as keyof typeof cur]])));
    await ctx.tx.payment.update({ where: { id: existing }, data: patch });
    remember(existing);
    return { index, status: "updated", id: existing, message: "Date/notes/tip updated; amount and invoice totals unchanged" };
  }

  const type = normalizePayment(d.type, d.cardType);
  const methodId = type.type === "OTHER" ? await findOrCreateMethod(ctx, type.method) : null;
  const due = await applyToInvoice(ctx, invoiceId, amount, date, index);
  const payment = await ctx.tx.payment.create({
    data: {
      companyId: ctx.companyId,
      invoiceId,
      date,
      notes,
      amount,
      tip,
      dueAfterPayment: due,
      type: type.type,
      ...subRecord(type, row, amount, methodId),
    },
    select: { id: true, card: { select: { id: true } }, check: { select: { id: true } }, cash: { select: { id: true } }, other: { select: { id: true } } },
  });
  ctx.journal.created("Payment", payment.id);
  const subs = { CardPayment: payment.card, CheckPayment: payment.check, CashPayment: payment.cash, OtherPayment: payment.other };
  for (const [model, sub] of Object.entries(subs)) if (sub) ctx.journal.created(model, sub.id);
  ctx.cache.set(CREATED, created(ctx).add(payment.id));
  remember(payment.id);
  return { index, status: "created", id: payment.id, message: due < 0 ? `Invoice #${invoiceId} is now overpaid by ${-due}` : undefined };
}

export const paymentsEntity: EntityDef = {
  ...paymentsInfo,
  fields: paymentsFields,
  validateRow: paymentsValidateRow,
  async importBatch(ctx, rows) {
    const results: RowResult[] = [];
    for (const row of rows) results.push(await importRow(ctx, row));
    return results;
  },
};
