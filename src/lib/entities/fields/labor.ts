import type { CellError, EntityKey, FieldDef, MappedRow } from "@/lib/types";

const MAX = 99999999;

export const laborInfo = {
  key: "labor" as const,
  label: "Labor",
  description: "Canned labor catalog (hours, rate, discount, tags).",
  dependsOn: [] as EntityKey[],
  legacyKey: "legacyId",
  matchHint: "Existing canned labor with the same name (case-insensitive), or a previously imported legacy id.",
};

export const laborFields: FieldDef[] = [
  {
    key: "legacyId",
    label: "Legacy ID",
    type: "string",
    description: "Labor id in your current data.",
    aliases: ["id", "labor id", "laborid", "labour id", "labor code", "op code", "operation code", "code"],
  },
  {
    key: "name",
    label: "Name",
    type: "string",
    required: true,
    max: 50,
    description: "Labor name (max 50 characters).",
    aliases: ["labor", "labor name", "labour", "labour name", "operation", "labor description", "title", "description"],
    example: "Brake pad replacement",
  },
  {
    key: "category",
    label: "Category",
    type: "string",
    description: "Category name; created if missing.",
    aliases: ["category name", "labor category", "type", "group", "department"],
  },
  {
    key: "notes",
    label: "Notes",
    type: "text",
    description: "Internal notes.",
    aliases: ["note", "comments", "memo", "details", "labor notes"],
  },
  {
    key: "hours",
    label: "Hours",
    type: "decimal",
    maxValue: MAX,
    description: "Labor hours. Defaults to 0.",
    aliases: ["hrs", "labor hours", "book hours", "billed hours", "time", "duration"],
    example: "1.5",
  },
  {
    key: "charge",
    label: "Rate / Hour",
    type: "decimal",
    maxValue: MAX,
    description: "Hourly charge. Defaults to 0.",
    aliases: ["rate", "labor rate", "hourly rate", "rate per hour", "price", "charge", "cost per hour"],
    example: "120",
  },
  {
    key: "discount",
    label: "Discount",
    type: "decimal",
    maxValue: MAX,
    description: "Flat discount; cannot exceed hours x rate.",
    aliases: ["disc", "discount amount", "labor discount"],
  },
  {
    key: "cannedLabor",
    label: "Canned",
    type: "boolean",
    description: "Show in the canned labor list. Defaults to true.",
    aliases: ["canned", "is canned", "canned labor", "template", "active"],
  },
  {
    key: "tags",
    label: "Tags",
    type: "string",
    description: "Comma-separated tag names (GENERAL tags, created if missing).",
    aliases: ["tag", "labels", "label", "keywords"],
    example: "brakes, front",
  },
];

const n = (v: MappedRow[string]) => (v === null || v === "" ? null : Number(v));

export function laborValidateRow(row: MappedRow): Omit<CellError, "row">[] {
  const errors: Omit<CellError, "row">[] = [];
  for (const f of ["hours", "charge", "discount"]) {
    const v = n(row[f]);
    if (v !== null && v < 0) errors.push({ field: f, message: "Must not be negative", severity: "error" });
  }
  const disc = n(row.discount) ?? 0;
  if (disc > (n(row.hours) ?? 0) * (n(row.charge) ?? 0))
    errors.push({ field: "discount", message: "Discount cannot exceed hours x rate", severity: "error" });
  return errors;
}
