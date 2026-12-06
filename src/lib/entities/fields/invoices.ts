import type { CellError, EntityKey, FieldDef, MappedRow } from "@/lib/types";

export const MONEY_MAX = 999999.99;

export const invoicesInfo = {
  key: "invoices" as const,
  label: "Invoices & Estimates",
  description:
    "Invoices and estimates with line items. One row per line item; rows sharing an invoice number form one invoice (header fields come from its first row).",
  dependsOn: ["clients", "vehicles", "services"] as EntityKey[],
  legacyKey: "legacyId",
  groupBy: "legacyId",
  matchHint:
    "Previously imported invoice number (id map), or an existing invoice whose id equals the legacy number. Updates touch header fields only; line items are never duplicated.",
};

const money = (key: string, label: string, description: string, aliases: string[]): FieldDef => ({
  key,
  label,
  type: "decimal",
  description,
  maxValue: MONEY_MAX,
  aliases,
});

export const INVOICE_LINE_FIELDS = [
  "serviceRef",
  "serviceName",
  "serviceDescription",
  "laborName",
  "laborHours",
  "laborRate",
  "materialName",
  "materialQty",
  "materialCost",
  "materialSell",
  "materialVendor",
  "itemDiscount",
] as const;

export const invoicesFields: FieldDef[] = [
  {
    key: "legacyId",
    label: "Invoice number",
    type: "string",
    required: true,
    max: 64,
    description: "Invoice / estimate / RO number. Used as the new id when it is all digits (≤ 20) and unused.",
    aliases: ["invoice number", "invoice #", "invoice no", "invoice id", "invoice", "ro number", "ro #", "ro", "repair order", "repair order number", "estimate number", "estimate #", "order number", "order #", "doc number", "document number", "num", "ticket number", "work order number"],
    example: "100245",
  },
  {
    key: "type",
    label: "Type",
    type: "string",
    description: "Invoice or Estimate (also accepts quote, RO, work order). Default Invoice.",
    aliases: ["invoice type", "document type", "doc type", "record type", "transaction type", "kind"],
    example: "Invoice",
  },
  { key: "clientRef", label: "Client legacy ID", type: "string", description: "Client id from your current data (resolved via the client import).", aliases: ["customer id", "client id", "customer number", "customer #", "cust id", "account number", "customer ref"] },
  { key: "clientEmail", label: "Client email", type: "email", description: "Matches an existing client by email.", aliases: ["customer email", "email", "client email", "e-mail"] },
  { key: "clientPhone", label: "Client phone", type: "phone", description: "Matches an existing client by phone (digits only).", aliases: ["customer phone", "phone", "mobile", "cell", "customer mobile", "phone number"] },
  { key: "clientName", label: "Client name", type: "string", description: "Matches an existing client by exact \"first last\".", aliases: ["customer", "customer name", "client", "client name", "name", "bill to", "customer full name"] },
  { key: "vehicleRef", label: "Vehicle legacy ID", type: "string", description: "Vehicle id from your current data.", aliases: ["vehicle id", "vehicle number", "unit id", "vehicle ref", "car id"] },
  { key: "vin", label: "VIN", type: "string", max: 17, description: "Matches an existing vehicle by VIN.", aliases: ["vehicle vin", "vin number", "vin #", "serial number"] },
  { key: "status", label: "Status", type: "string", description: "Invoice status label; created if missing.", aliases: ["invoice status", "status name", "state", "payment status", "label"] },
  { key: "column", label: "Shop column", type: "string", description: "Shop pipeline column title (e.g. In Progress, Delivered, Completed). Default: Pending for estimates, In Progress for invoices.", aliases: ["workflow", "workflow status", "pipeline", "stage", "board column", "column", "ro status"] },
  { key: "date", label: "Date", type: "date", description: "Invoice date (created at). Default: now.", aliases: ["invoice date", "created at", "created", "created date", "date created", "posted date", "order date", "estimate date", "ro date", "date in", "txn date", "transaction date"] },
  { key: "dueDate", label: "Due date", type: "date", description: "Payment / promised due date.", aliases: ["due date", "due", "date due", "promised date", "promise date", "payment due"] },
  money("subtotal", "Subtotal", "Before tax and discount. Computed from line items when empty.", ["sub total", "sub-total", "subtotal amount", "total before tax", "net amount"]),
  money("discount", "Discount", "Total discount amount. Defaults to the sum of line discounts; any extra becomes an invoice-level discount.", ["total discount", "discount amount", "discounts", "invoice discount"]),
  { key: "taxRate", label: "Tax rate %", type: "decimal", maxValue: 100, description: "Tax percentage (stored as the invoice tax rate). Derived from tax amount when empty.", aliases: ["tax rate", "tax %", "tax percent", "sales tax rate", "tax pct"] },
  money("taxAmount", "Tax amount", "Tax in money. Used to derive the rate and the grand total.", ["tax", "tax amount", "sales tax", "total tax", "taxes", "tax total", "vat"]),
  { key: "taxLabor", label: "Tax labor", type: "boolean", description: "Whether labor was taxed. Default false.", aliases: ["labor taxable", "tax on labor", "taxable labor"] },
  money("grandTotal", "Grand total", "Final total. Computed when empty.", ["total", "grand total", "invoice total", "total amount", "amount", "total due", "balance total", "total price"]),
  money("deposit", "Deposit", "Deposit already received.", ["deposit amount", "down payment", "deposit paid", "prepayment"]),
  money("paid", "Amount paid", "Total already paid, stored as the invoice's total payment (no payment records are created). If you later import payments for this invoice, its total paid is recalculated from those payment records, so this value is replaced, never added to.", ["paid", "amount paid", "total paid", "payments", "paid amount", "payment total", "payments total"]),
  { key: "internalNotes", label: "Internal notes", type: "text", max: 1000, description: "Notes visible to staff only.", aliases: ["internal notes", "notes", "private notes", "tech notes", "memo", "internal memo", "comments"] },
  { key: "customerNotes", label: "Customer notes", type: "text", max: 1000, description: "Notes shown to the customer.", aliases: ["customer notes", "customer note", "public notes", "message", "customer message", "recommendations"] },
  { key: "terms", label: "Terms", type: "text", description: "Payment terms.", aliases: ["terms", "payment terms", "invoice terms"] },
  { key: "policy", label: "Policy", type: "text", description: "Warranty / shop policy text.", aliases: ["policy", "warranty", "disclaimer", "shop policy"] },
  { key: "serviceRef", label: "Service legacy ID", type: "string", description: "Line: catalog service id from your current data.", aliases: ["service id", "job id", "canned service id"] },
  { key: "serviceName", label: "Service name", type: "string", max: 100, description: "Line: service / job name. Linked to a catalog service by name or created.", aliases: ["service", "service name", "job", "job name", "job title", "concern", "line description", "canned job"] },
  { key: "serviceDescription", label: "Service description", type: "text", description: "Line: service description.", aliases: ["service description", "job description", "correction", "cause", "line notes"] },
  { key: "laborName", label: "Labor name", type: "string", description: "Line: labor description. Defaults to the service name when labor numbers are present.", aliases: ["labor", "labor name", "labor description", "labor line", "operation", "labor operation"] },
  { key: "laborHours", label: "Labor hours", type: "decimal", maxValue: 9999999999, description: "Line: hours billed.", aliases: ["hours", "labor hours", "hrs", "billed hours", "labor hrs", "time"] },
  money("laborRate", "Labor rate", "Line: charge per hour.", ["rate", "labor rate", "hourly rate", "labor price", "rate per hour", "labor charge"]),
  { key: "materialName", label: "Part / material name", type: "string", description: "Line: part or material name.", aliases: ["part", "part name", "part description", "material", "material name", "product", "item", "item name", "parts"] },
  { key: "materialQty", label: "Part quantity", type: "decimal", maxValue: 99999999.99, description: "Line: part quantity. Default 1.", aliases: ["qty", "quantity", "part qty", "part quantity", "units", "count"] },
  money("materialCost", "Part cost", "Line: unit cost (what the shop paid).", ["cost", "part cost", "unit cost", "cost price", "wholesale"]),
  money("materialSell", "Part price", "Line: unit sell price.", ["price", "part price", "unit price", "sell price", "retail", "list price", "sale price"]),
  { key: "materialVendor", label: "Part vendor", type: "string", description: "Line: vendor name; created if missing.", aliases: ["vendor", "supplier", "part vendor", "distributor"] },
  money("itemDiscount", "Line discount", "Line: discount amount (applied to labor when present, else to the part).", ["line discount", "item discount", "discount line"]),
];

export function normalizeInvoiceType(v: unknown): "Invoice" | "Estimate" | null {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return "Invoice";
  if (/estim|quote|proposal|^est$/.test(s)) return "Estimate";
  if (/invoice|^inv$|^ro$|repair order|work ?order|^wo$|sale/.test(s)) return "Invoice";
  return null;
}

const present = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";
const NON_NEG = ["subtotal", "discount", "taxRate", "taxAmount", "grandTotal", "deposit", "paid", "laborHours", "laborRate", "materialCost", "materialSell", "itemDiscount"];

export function invoicesValidateRow(row: MappedRow): Omit<CellError, "row">[] {
  const out: Omit<CellError, "row">[] = [];
  const err = (field: string, message: string, severity: CellError["severity"] = "error") =>
    out.push({ field, message, severity });
  if (normalizeInvoiceType(row.type) === null) err("type", `Unknown type "${row.type}" (use Invoice or Estimate)`);
  for (const k of NON_NEG) if (typeof row[k] === "number" && (row[k] as number) < 0) err(k, "Must not be negative");
  if (typeof row.materialQty === "number" && row.materialQty <= 0) err("materialQty", "Quantity must be greater than 0");
  const laborNums = present(row.laborHours) || present(row.laborRate);
  if (laborNums && !present(row.laborName) && !present(row.serviceName)) err("laborName", "Labor hours/rate need a labor or service name");
  const partNums = present(row.materialQty) || present(row.materialCost) || present(row.materialSell) || present(row.materialVendor);
  if (partNums && !present(row.materialName)) err("materialName", "Part quantity/price need a part name");
  if (present(row.itemDiscount) && !present(row.materialName) && !present(row.laborName) && !laborNums)
    err("itemDiscount", "Line discount needs a labor or part on the same row");
  const s = row.serviceName;
  if (typeof s === "string" && s.trim().length === 1) err("serviceName", "Service name must be at least 2 characters");
  if (typeof row.vin === "string" && row.vin.trim() && row.vin.trim().length !== 17)
    err("vin", "VIN is usually 17 characters", "warning");
  return out;
}
