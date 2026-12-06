import type { EntityKey, FieldDef } from "@/lib/types";

export const vendorsInfo = {
  key: "vendors" as const,
  label: "Vendors",
  description: "Parts suppliers and vendors.",
  dependsOn: [] as EntityKey[],
  legacyKey: "legacyId",
  matchHint: "Existing vendor with the same company name (case-insensitive).",
};

export const vendorsFields: FieldDef[] = [
  {
    key: "legacyId",
    label: "Legacy ID",
    type: "string",
    description: "Vendor id in your current data.",
    aliases: ["id", "vendor id", "vendorid", "supplier id", "vendor #", "vendor number"],
  },
  {
    key: "companyName",
    label: "Company name",
    type: "string",
    required: true,
    description: "Vendor business name (required).",
    aliases: ["company", "company name", "vendor", "vendor name", "supplier", "supplier name", "business name", "display name"],
    example: "NAPA Auto Parts",
  },
  {
    key: "name",
    label: "Contact name",
    type: "string",
    description: "Contact person.",
    aliases: ["name", "contact", "contact name", "rep", "sales rep", "contact person", "full name"],
  },
  { key: "website", label: "Website", type: "string", description: "Website URL.", aliases: ["website", "web", "url", "site", "web site"] },
  { key: "email", label: "Email", type: "email", description: "Email.", aliases: ["email", "e-mail", "email address", "vendor email", "contact email"] },
  { key: "phone", label: "Phone", type: "phone", description: "Phone; stored digits-only.", aliases: ["phone", "phone number", "telephone", "tel", "mobile", "main phone", "vendor phone"] },
  { key: "countryCode", label: "Country code", type: "string", max: 5, description: "Phone country (default US).", aliases: ["country code", "country"] },
  { key: "address", label: "Address", type: "string", description: "Street address.", aliases: ["address", "street", "address 1", "address1", "billing address"] },
  { key: "city", label: "City", type: "string", description: "City.", aliases: ["city", "town"] },
  { key: "state", label: "State", type: "string", description: "State.", aliases: ["state", "province", "region"] },
  { key: "zip", label: "ZIP", type: "string", description: "Postal code.", aliases: ["zip", "zip code", "postal code", "postcode"] },
  { key: "notes", label: "Notes", type: "text", description: "Notes.", aliases: ["notes", "note", "memo", "comments"] },
];
