import type { CellError, EntityKey, FieldDef, MappedRow } from "@/lib/types";
import { MONEY_MAX } from "./invoices";

export const paymentsInfo = {
  key: "payments" as const,
  label: "Payments",
  description:
    "Payments against imported invoices. Each row creates a payment; the invoice's total paid becomes the sum of its payment records (replacing any \"Amount paid\" from the invoice import, so nothing is counted twice) and due is updated. Paying an estimate converts it to an invoice, like the platform.",
  dependsOn: ["invoices"] as EntityKey[],
  legacyKey: "legacyId",
  matchHint: "Previously imported payment id, or a payment on the same invoice with the same date and amount.",
};

export const paymentsFields: FieldDef[] = [
  { key: "legacyId", label: "Payment ID", type: "string", description: "Payment id in your current data (optional; improves duplicate detection).", aliases: ["payment id", "payment number", "payment #", "transaction id", "receipt number", "receipt #", "txn id", "reference"] },
  { key: "invoiceRef", label: "Invoice number", type: "string", required: true, description: "Legacy invoice number this payment belongs to.", aliases: ["invoice number", "invoice #", "invoice no", "invoice id", "invoice", "ro number", "ro #", "ro", "repair order", "order number", "applied to", "doc number"], example: "100245" },
  { key: "date", label: "Date", type: "date", description: "Payment date. Default: the invoice date.", aliases: ["payment date", "date paid", "paid date", "paid on", "received date", "transaction date", "txn date", "posted date", "created at"] },
  { key: "amount", label: "Amount", type: "decimal", required: true, maxValue: MONEY_MAX, description: "Amount paid (greater than 0).", aliases: ["amount", "payment amount", "amount paid", "paid", "total", "paid amount", "payment total", "received"], example: "250.00" },
  { key: "tip", label: "Tip", type: "decimal", maxValue: MONEY_MAX, description: "Tip amount.", aliases: ["tip", "tips", "gratuity", "tip amount"] },
  { key: "type", label: "Method", type: "string", description: "card, check, cash or other (e.g. visa, credit card, zelle → other with that method name). Default other.", aliases: ["payment method", "method", "payment type", "type", "tender", "tender type", "paid by", "payment mode"], example: "Visa" },
  { key: "cardType", label: "Card brand", type: "string", description: "Visa, Mastercard, Amex, Discover (card payments). Inferred from the method when empty.", aliases: ["card type", "card brand", "brand", "card"] },
  { key: "cardLast4", label: "Card last 4", type: "string", description: "Last 4 digits only — full card numbers are never stored.", aliases: ["last 4", "last four", "card last 4", "card number", "cc last 4", "masked card"] },
  { key: "checkNumber", label: "Check number", type: "string", description: "Check number (check payments).", aliases: ["check number", "check #", "check no", "cheque number", "check num"] },
  { key: "notes", label: "Notes", type: "text", description: "Payment notes.", aliases: ["notes", "memo", "comment", "comments", "description", "payment notes"] },
];

export type PayType = "CARD" | "CHECK" | "CASH" | "OTHER";
export type CardBrand = "MASTERCARD" | "VISA" | "AMEX" | "DISCOVER" | "OTHER";

const brandOf = (s: string): CardBrand | null =>
  /visa/.test(s) ? "VISA" : /master|^mc$/.test(s) ? "MASTERCARD" : /amex|american/.test(s) ? "AMEX" : /discover/.test(s) ? "DISCOVER" : null;

/** Normalizes a free-text method; unknown methods become OTHER with the text kept as the method name. */
export function normalizePayment(typeRaw: unknown, cardRaw?: unknown): { type: PayType; cardType: CardBrand | null; method: string | null } {
  const raw = String(typeRaw ?? "").trim();
  const s = raw.toLowerCase();
  const card = String(cardRaw ?? "").trim().toLowerCase();
  const brand = brandOf(card) ?? brandOf(s);
  if (brand || /card|credit|debit|^cc$|stripe|square|clover/.test(s)) return { type: "CARD", cardType: brand ?? "OTHER", method: null };
  if (/che(ck|que)|^chk$/.test(s)) return { type: "CHECK", cardType: null, method: null };
  if (/cash/.test(s)) return { type: "CASH", cardType: null, method: null };
  if (!s || s === "other") return { type: "OTHER", cardType: null, method: null };
  return { type: "OTHER", cardType: null, method: raw };
}

export function paymentsValidateRow(row: MappedRow): Omit<CellError, "row">[] {
  const out: Omit<CellError, "row">[] = [];
  if (typeof row.amount === "number" && row.amount <= 0) out.push({ field: "amount", message: "Amount must be greater than 0", severity: "error" });
  if (typeof row.tip === "number" && row.tip < 0) out.push({ field: "tip", message: "Tip must not be negative", severity: "error" });
  const last4 = row.cardLast4;
  if (last4 !== null && last4 !== undefined && String(last4).replace(/\D/g, "").length > 4)
    out.push({ field: "cardLast4", message: "Only the last 4 digits are kept", severity: "warning" });
  const t = normalizePayment(row.type, row.cardType);
  if (t.method) out.push({ field: "type", message: `Imported as "Other" payment method "${t.method}"`, severity: "warning" });
  return out;
}
