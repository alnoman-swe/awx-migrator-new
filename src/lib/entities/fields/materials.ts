import type { CellError, EntityKey, FieldDef, MappedRow } from "@/lib/types";

const MAX = 99999999;

export const materialsInfo = {
  key: "materials" as const,
  label: "Materials",
  description: "Material / parts catalog (not linked to any invoice).",
  dependsOn: ["vendors"] as EntityKey[],
  legacyKey: "legacyId",
  matchHint: "Existing catalog material (no invoice) with the same name (case-insensitive), or a previously imported legacy id.",
};

export const materialsFields: FieldDef[] = [
  {
    key: "legacyId",
    label: "Legacy ID",
    type: "string",
    description: "Material id in your current data.",
    aliases: ["id", "material id", "part id", "partid", "item id", "sku", "part number", "part #", "part no"],
  },
  {
    key: "name",
    label: "Name",
    type: "string",
    required: true,
    description: "Material / part name.",
    aliases: ["material", "material name", "part", "part name", "item", "item name", "product", "product name", "description"],
    example: "Brake pads (front)",
  },
  {
    key: "vendor",
    label: "Vendor",
    type: "string",
    description: "Vendor company name; created if missing.",
    aliases: ["vendor name", "supplier", "supplier name", "distributor", "manufacturer", "brand", "vendor company"],
  },
  {
    key: "category",
    label: "Category",
    type: "string",
    description: "Category name; created if missing.",
    aliases: ["category name", "part category", "type", "group", "part type"],
  },
  {
    key: "notes",
    label: "Notes",
    type: "text",
    max: 500,
    description: "Notes (max 500 characters).",
    aliases: ["note", "comments", "memo", "details", "long description"],
  },
  {
    key: "quantity",
    label: "Quantity",
    type: "decimal",
    maxValue: 99999999.99,
    description: "Default quantity. Defaults to 1.",
    aliases: ["qty", "quantity on hand", "on hand", "stock", "units", "count"],
    example: "1",
  },
  {
    key: "cost",
    label: "Cost",
    type: "decimal",
    maxValue: MAX,
    description: "Unit cost. Defaults to 0.",
    aliases: ["unit cost", "cost price", "purchase price", "buy price", "wholesale", "our cost"],
  },
  {
    key: "sell",
    label: "Sell Price",
    type: "decimal",
    maxValue: MAX,
    description: "Unit sell price (platform requires at least 1).",
    aliases: ["price", "sell price", "retail", "retail price", "unit price", "list price", "sale price", "msrp"],
    example: "89.99",
  },
  {
    key: "discount",
    label: "Discount",
    type: "decimal",
    maxValue: MAX,
    description: "Flat discount. Defaults to 0.",
    aliases: ["disc", "discount amount"],
  },
  {
    key: "tags",
    label: "Tags",
    type: "string",
    description: "Comma-separated tag names (GENERAL tags, created if missing).",
    aliases: ["tag", "labels", "label", "keywords"],
  },
];

const n = (v: MappedRow[string]) => (v === null || v === "" ? null : Number(v));

export function materialsValidateRow(row: MappedRow): Omit<CellError, "row">[] {
  const errors: Omit<CellError, "row">[] = [];
  for (const f of ["quantity", "cost", "sell", "discount"]) {
    const v = n(row[f]);
    if (v !== null && v < 0) errors.push({ field: f, message: "Must not be negative", severity: "error" });
  }
  const sell = n(row.sell);
  if (sell === null || sell < 1)
    errors.push({ field: "sell", message: "Platform expects a sell price of at least 1", severity: "warning" });
  return errors;
}
