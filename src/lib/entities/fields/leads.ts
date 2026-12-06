import type { CellError, EntityKey, FieldDef, MappedRow } from "@/lib/types";

export const leadsInfo = {
  key: "leads" as const,
  label: "Leads",
  description: "Sales pipeline leads, placed in a sales column with optional tags.",
  dependsOn: ["clients"] as EntityKey[],
  legacyKey: "legacyId",
  matchHint: "Existing lead with the same email or phone and the same created date.",
};

export const leadsFields: FieldDef[] = [
  { key: "legacyId", label: "Legacy ID", type: "string", description: "Lead id in your current data.", aliases: ["id", "lead id", "leadid", "lead #", "opportunity id"] },
  {
    key: "clientName",
    label: "Client name",
    type: "string",
    required: true,
    description: "Full name of the lead.",
    aliases: ["name", "full name", "client name", "customer name", "lead name", "contact name", "customer", "contact"],
    example: "Jane Doe",
  },
  { key: "clientEmail", label: "Email", type: "email", description: "Lead email.", aliases: ["email", "e-mail", "email address", "lead email", "customer email", "client email"] },
  { key: "clientPhone", label: "Phone", type: "phone", description: "Lead phone; stored digits-only.", aliases: ["phone", "mobile", "cell", "phone number", "lead phone", "customer phone", "client phone"] },
  { key: "countryCode", label: "Country code", type: "string", max: 5, description: "Phone country (default US).", aliases: ["country code", "country"] },
  {
    key: "clientRef",
    label: "Client legacy ID",
    type: "string",
    description: "Optional link to an imported client by legacy id.",
    aliases: ["customer id", "customerid", "client id", "clientid", "customer #"],
  },
  { key: "vehicleInfo", label: "Vehicle", type: "string", description: "Free text e.g. '2018 Toyota Camry'.", aliases: ["vehicle", "vehicle info", "car", "year make model", "ymm", "vehicle description"] },
  { key: "services", label: "Services", type: "text", description: "Requested services (free text).", aliases: ["services", "service", "service requested", "services requested", "interest", "job", "request", "concern"] },
  { key: "source", label: "Source", type: "string", description: "Lead source (default 'Import').", aliases: ["source", "lead source", "channel", "utm source", "referral", "how did you hear"] },
  { key: "comments", label: "Comments", type: "text", description: "Comments / notes.", aliases: ["comments", "comment", "notes", "note", "message", "description", "details"] },
  { key: "column", label: "Pipeline column", type: "string", description: "Sales column title; defaults to the first column.", aliases: ["column", "stage", "status", "pipeline stage", "lead status", "deal stage"] },
  { key: "tags", label: "Tags", type: "string", description: "Comma-separated sales tags; created if missing.", aliases: ["tags", "tag", "labels", "label"] },
  { key: "createdAt", label: "Created at", type: "date", description: "Original lead date.", aliases: ["created", "created at", "date", "lead date", "date created", "submitted", "submitted at"] },
];

export function leadsValidateRow(row: MappedRow): Omit<CellError, "row">[] {
  if (!row.clientEmail && !row.clientPhone) {
    return [{ field: "clientPhone", message: "No email or phone: lead cannot be contacted or deduplicated", severity: "warning" }];
  }
  return [];
}
