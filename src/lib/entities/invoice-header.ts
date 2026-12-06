import { customAlphabet } from "nanoid";
import { parseDate } from "@/lib/transform";
import { RowError, type ImportContext, type IndexedRow, type MappedRow } from "@/lib/types";
import { MONEY_MAX } from "./fields/invoices";
import { cents, lineTotals, type InvoiceLine } from "./invoice-items";
import { cellBool, cellNum, cellStr } from "./services";

export function cellDate(row: MappedRow, k: string, index: number): string | null {
  const s = cellStr(row, k);
  if (!s) return null;
  const d = /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : parseDate(s);
  if (!d) throw new RowError(index, `"${s}" is not a valid date`, k);
  return d;
}

export const noonUtc = (ymd: string) => new Date(`${ymd}T12:00:00.000Z`);

export interface Money {
  subtotal: number;
  discount: number;
  extraDiscount: number;
  tax: number;
  taxLabor: boolean;
  grandTotal: number;
  deposit: number;
  totalPayment: number;
  due: number;
  profit: number;
  warning?: string;
}

export function assertMoney(values: Record<string, number | null | undefined>, index: number) {
  for (const [k, v] of Object.entries(values)) {
    if (v === null || v === undefined) continue;
    if (!Number.isFinite(v) || Math.abs(v) > MONEY_MAX)
      throw new RowError(index, `${k} ${v} is outside the invoice limit of ±${MONEY_MAX}`, k);
  }
}

/** Header money, falling back to the platform's own arithmetic for anything not provided. */
export function computeMoney(row: IndexedRow, lines: InvoiceLine[]): Money {
  const { data, index } = row;
  const t = lineTotals(lines);
  const subtotal = cellNum(data, "subtotal", index) ?? t.subtotal;
  const discount = cellNum(data, "discount", index) ?? t.lineDiscount;
  const taxAmount = cellNum(data, "taxAmount", index);
  let taxLabor = cellBool(data, "taxLabor") ?? false;
  let base = t.materialSubtotal + (taxLabor ? t.laborTotal : 0);
  if (base === 0 && subtotal > 0 && taxAmount) {
    base = subtotal;
    taxLabor = t.laborTotal > 0;
  }
  const tax = cellNum(data, "taxRate", index) ?? (taxAmount && base > 0 ? cents((taxAmount / base) * 100) : 0);
  if (tax < 0 || tax > 100) throw new RowError(index, `Tax rate ${tax}% is not between 0 and 100 (check tax amount vs. subtotal)`, "taxAmount");
  const taxAdd = taxAmount ?? (tax > 0 ? cents(base * (tax / 100)) : 0);
  const computedTotal = cents(subtotal - discount + taxAdd);
  const givenTotal = cellNum(data, "grandTotal", index);
  const grandTotal = givenTotal ?? computedTotal;
  const deposit = cellNum(data, "deposit", index) ?? 0;
  const totalPayment = cellNum(data, "paid", index) ?? 0;
  const due = cents(grandTotal - deposit - totalPayment);
  const extraDiscount = cents(discount - t.lineDiscount);
  const money: Money = {
    subtotal,
    discount,
    extraDiscount: extraDiscount > 0 ? extraDiscount : 0,
    tax,
    taxLabor,
    grandTotal,
    deposit,
    totalPayment,
    due,
    profit: Math.round(grandTotal - t.cost),
  };
  assertMoney({ subtotal, discount, taxAmount, grandTotal, deposit, paid: totalPayment, due }, index);
  if (givenTotal !== null && lines.length && Math.abs(givenTotal - computedTotal) > 0.01)
    money.warning = `Grand total ${givenTotal} differs from line items (${computedTotal}); stored as given`;
  return money;
}

const random10 = customAlphabet("1234567890", 10);

export async function newInvoiceId(ctx: ImportContext, legacy: string): Promise<string> {
  const free = async (id: string) => !(await ctx.tx.invoice.findUnique({ where: { id }, select: { id: true } }));
  if (/^\d{1,20}$/.test(legacy) && (await free(legacy))) return legacy;
  for (let i = 0; i < 10; i++) {
    const id = random10();
    if (await free(id)) return id;
  }
  throw new Error("Could not generate a unique invoice id");
}

export async function findExistingInvoice(ctx: ImportContext, legacy: string): Promise<string | null> {
  const mapped = ctx.idMap.get("invoices", legacy);
  for (const id of mapped === undefined ? [legacy] : [String(mapped), legacy]) {
    const found = await ctx.tx.invoice.findFirst({ where: { id, companyId: ctx.companyId }, select: { id: true } });
    if (found) return found.id;
  }
  // The id map lives on local disk and is lost on redeploy; the legacy tag written into the notes survives.
  const tagged = await ctx.tx.invoice.findFirst({
    where: { companyId: ctx.companyId, internalNotes: { endsWith: legacyTag(legacy) } },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  return tagged?.id ?? null;
}

export const legacyTag = (legacy: string) => `Imported from legacy invoice #${legacy}`;

export interface Placement {
  columnId: number | null;
  type: "Invoice" | "Estimate";
  isWorkOrder: boolean;
  delivered: boolean;
  completed: boolean;
}

/** Mirrors createInvoice/updateInvoiceStatus: In Progress forces Invoice; Delivered/Completed stamp dates. */
export async function placeInvoice(ctx: ImportContext, type: "Invoice" | "Estimate", title: string | null, index: number): Promise<Placement> {
  const wanted = title ?? (type === "Estimate" ? "Pending" : "In Progress");
  const key = `invoice-column:${wanted.toLowerCase()}`;
  let col = ctx.cache.get(key) as { id: number; title: string } | null | undefined;
  if (col === undefined) {
    col = await ctx.tx.column.findFirst({
      where: { companyId: ctx.companyId, type: "shop", title: { equals: wanted, mode: "insensitive" } },
      select: { id: true, title: true },
      orderBy: { order: "asc" },
    });
    ctx.cache.set(key, col);
  }
  if (!col && title) {
    const all = await ctx.tx.column.findMany({ where: { companyId: ctx.companyId, type: "shop" }, select: { title: true } });
    throw new RowError(index, `Shop column "${title}" not found (available: ${all.map((c) => c.title).join(", ") || "none"})`, "column");
  }
  const t = col?.title ?? "";
  const finalType = t === "In Progress" ? "Invoice" : type;
  return {
    columnId: col?.id ?? null,
    type: finalType,
    isWorkOrder: finalType === "Invoice",
    delivered: t === "Delivered",
    completed: t === "Completed",
  };
}
