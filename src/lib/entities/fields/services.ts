import type { CellError, EntityKey, FieldDef, MappedRow } from "@/lib/types";

export const servicesInfo = {
  key: "services" as const,
  label: "Services",
  description: "Canned service catalog (name, description, category).",
  dependsOn: [] as EntityKey[],
  legacyKey: "legacyId",
  matchHint: "Existing canned service with the same name (case-insensitive), or a previously imported legacy id.",
};

export const servicesFields: FieldDef[] = [
  {
    key: "legacyId",
    label: "Legacy ID",
    type: "string",
    description: "Service id in your current data; used to link invoice lines.",
    aliases: ["id", "service id", "serviceid", "canned service id", "job id", "item id", "code", "service code"],
  },
  {
    key: "name",
    label: "Name",
    type: "string",
    required: true,
    max: 100,
    description: "Service name (2-100 characters).",
    aliases: ["service", "service name", "canned service", "job", "job name", "title", "item", "item name", "description"],
    example: "Oil Change",
  },
  {
    key: "description",
    label: "Description",
    type: "text",
    max: 1500,
    description: "Long description shown on estimates.",
    aliases: ["details", "service description", "job description", "notes", "long description", "memo"],
  },
  {
    key: "category",
    label: "Category",
    type: "string",
    description: "Category name; created if missing.",
    aliases: ["category name", "service category", "type", "group", "department", "job category"],
  },
  {
    key: "canned",
    label: "Canned",
    type: "boolean",
    description: "Show in the canned services list. Defaults to true.",
    aliases: ["is canned", "canned service", "active", "template"],
  },
];

export function servicesValidateRow(row: MappedRow): Omit<CellError, "row">[] {
  const name = typeof row.name === "string" ? row.name.trim() : "";
  return name && name.length < 2
    ? [{ field: "name", message: "Service name must be at least 2 characters", severity: "error" }]
    : [];
}
