import type { CellError, EntityKey, FieldDef, MappedRow } from "@/lib/types";

export const clientsInfo = {
  key: "clients" as const,
  label: "Clients",
  description: "Customers with contact details, address, source and tag.",
  dependsOn: [] as EntityKey[],
  legacyKey: "legacyId",
  matchHint: "Existing client with the same email (case-insensitive) or the same phone number (last 10 digits).",
};

export const clientsFields: FieldDef[] = [
  {
    key: "legacyId",
    label: "Legacy ID",
    type: "string",
    description: "Customer id in your current data; used to link vehicles, invoices and leads.",
    aliases: ["id", "customer id", "customerid", "client id", "clientid", "customer #", "customer number", "cust id", "cust #", "account number", "account #"],
  },
  {
    key: "firstName",
    label: "First name",
    type: "string",
    max: 50,
    description: "Required. If only a company name is mapped, it is used here.",
    aliases: ["first name", "first", "fname", "firstname", "customer first name", "client first name", "given name", "contact first name"],
    example: "John",
  },
  {
    key: "lastName",
    label: "Last name",
    type: "string",
    max: 50,
    description: "Last name.",
    aliases: ["last name", "last", "lname", "lastname", "surname", "customer last name", "client last name", "family name", "contact last name"],
    example: "Smith",
  },
  {
    key: "email",
    label: "Email",
    type: "email",
    description: "Primary email; used for duplicate detection.",
    aliases: ["email", "e-mail", "email address", "customer email", "client email", "primary email", "main email"],
  },
  {
    key: "mobile",
    label: "Mobile",
    type: "phone",
    description: "Phone; stored digits-only like the platform (US 10 digits).",
    aliases: ["mobile", "phone", "cell", "cell phone", "mobile phone", "phone number", "primary phone", "customer phone", "home phone", "work phone", "telephone", "tel", "phone 1", "main phone"],
  },
  {
    key: "countryCode",
    label: "Country code",
    type: "string",
    max: 5,
    description: "ISO country of the phone number (default US).",
    aliases: ["country code", "country", "phone country"],
    example: "US",
  },
  { key: "address", label: "Address", type: "string", max: 200, description: "Street address.", aliases: ["address", "street", "address 1", "address1", "address line 1", "street address", "billing address", "mailing address"] },
  { key: "city", label: "City", type: "string", max: 100, description: "City.", aliases: ["city", "town", "billing city"] },
  { key: "state", label: "State", type: "string", description: "State / province.", aliases: ["state", "province", "region", "st", "billing state"] },
  { key: "zip", label: "ZIP", type: "string", description: "Postal code.", aliases: ["zip", "zip code", "zipcode", "postal code", "postcode", "postal", "billing zip"] },
  {
    key: "customerCompany",
    label: "Company",
    type: "string",
    max: 100,
    description: "Customer's business name.",
    aliases: ["company", "company name", "business", "business name", "customer company", "organization", "fleet name"],
  },
  {
    key: "isFleet",
    label: "Fleet account",
    type: "boolean",
    description: "Fleet customer; creates the Fleet record like the platform.",
    aliases: ["fleet", "is fleet", "fleet account", "fleet customer", "commercial", "customer type"],
  },
  { key: "notes", label: "Notes", type: "text", description: "Free-form notes.", aliases: ["notes", "note", "comments", "memo", "customer notes", "remarks"] },
  {
    key: "source",
    label: "Source",
    type: "string",
    description: "Lead source name; created if missing.",
    aliases: ["source", "lead source", "referral source", "marketing source", "how did you hear", "referred by", "referral"],
  },
  {
    key: "tag",
    label: "Tag",
    type: "string",
    description: "Client tag name; created if missing.",
    aliases: ["tag", "tags", "label", "customer tag", "customer type", "group", "category"],
  },
  {
    key: "createdAt",
    label: "Created at",
    type: "date",
    description: "Original creation date (historical dates allowed).",
    aliases: ["created", "created at", "created date", "date created", "customer since", "since", "date added", "added"],
  },
];

export function clientsValidateRow(row: MappedRow): Omit<CellError, "row">[] {
  const errs: Omit<CellError, "row">[] = [];
  if (!row.firstName && !row.customerCompany) {
    errs.push({ field: "firstName", message: "First name (or company) is required", severity: "error" });
  }
  if (row.address && !(row.city && row.state)) {
    errs.push({ field: "address", message: "Platform expects city and state when an address is set", severity: "warning" });
  }
  if (!row.email && !row.mobile) {
    errs.push({ field: "mobile", message: "No email or phone: duplicates cannot be detected", severity: "warning" });
  }
  return errs;
}
