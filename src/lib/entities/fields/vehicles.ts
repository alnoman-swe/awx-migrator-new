import type { CellError, EntityKey, FieldDef, MappedRow } from "@/lib/types";

export const vehiclesInfo = {
  key: "vehicles" as const,
  label: "Vehicles",
  description: "Customer vehicles linked to clients.",
  dependsOn: ["clients"] as EntityKey[],
  legacyKey: "legacyId",
  matchHint: "Existing vehicle with the same VIN; without a VIN, same client + year + make + model.",
};

export const vehiclesFields: FieldDef[] = [
  {
    key: "legacyId",
    label: "Legacy ID",
    type: "string",
    description: "Vehicle id in your current data; used to link invoices.",
    aliases: ["id", "vehicle id", "vehicleid", "vehicle #", "unit id", "unit number", "unit #"],
  },
  {
    key: "clientRef",
    label: "Client legacy ID",
    type: "string",
    description: "Owner's id in your current data (as imported with clients).",
    aliases: ["customer id", "customerid", "client id", "clientid", "owner id", "customer #", "customer number", "cust id"],
  },
  { key: "clientEmail", label: "Client email", type: "email", description: "Owner email (matching fallback).", aliases: ["customer email", "client email", "owner email", "email"] },
  { key: "clientPhone", label: "Client phone", type: "phone", description: "Owner phone (matching fallback).", aliases: ["customer phone", "client phone", "owner phone", "phone", "mobile"] },
  { key: "clientName", label: "Client name", type: "string", description: "Owner full name, exact (matching fallback).", aliases: ["customer", "customer name", "client", "client name", "owner", "owner name"] },
  { key: "year", label: "Year", type: "int", description: "Model year.", aliases: ["year", "yr", "model year", "vehicle year"], example: "2018" },
  { key: "make", label: "Make", type: "string", description: "Manufacturer.", aliases: ["make", "manufacturer", "brand", "vehicle make", "mfr"], example: "Toyota" },
  { key: "model", label: "Model", type: "string", max: 50, description: "Model.", aliases: ["model", "vehicle model"], example: "Camry" },
  { key: "submodel", label: "Submodel", type: "string", description: "Trim / submodel.", aliases: ["submodel", "sub model", "trim", "series", "style"] },
  { key: "type", label: "Type", type: "string", description: "Body type.", aliases: ["type", "body", "body type", "body style", "vehicle type"] },
  { key: "transmission", label: "Transmission", type: "string", description: "Transmission.", aliases: ["transmission", "trans", "gearbox"] },
  { key: "engineSize", label: "Engine", type: "string", description: "Engine size.", aliases: ["engine", "engine size", "displacement", "motor", "engine type"] },
  { key: "license", label: "License plate", type: "string", description: "Plate number.", aliases: ["license", "license plate", "plate", "plate #", "plate number", "tag #", "lic", "license #"] },
  { key: "vin", label: "VIN", type: "string", description: "17-char VIN; uppercased; used for duplicates.", aliases: ["vin", "vin #", "vin number", "vehicle identification number", "serial", "serial number"] },
  { key: "color", label: "Color", type: "string", description: "Color name; created if missing.", aliases: ["color", "colour", "exterior color", "paint"] },
  { key: "notes", label: "Notes", type: "text", description: "Notes.", aliases: ["notes", "note", "memo", "vehicle notes", "comments"] },
  { key: "createdAt", label: "Created at", type: "date", description: "Original creation date.", aliases: ["created", "created at", "date created", "date added"] },
];

export function vehiclesValidateRow(row: MappedRow): Omit<CellError, "row">[] {
  const errs: Omit<CellError, "row">[] = [];
  const vin = typeof row.vin === "string" ? row.vin.trim() : "";
  if (vin && !/^[A-HJ-NPR-Z0-9]{17}$/i.test(vin)) {
    errs.push({ field: "vin", message: "VIN is not a standard 17-character VIN", severity: "warning" });
  }
  if (typeof row.year === "number" && (row.year < 1900 || row.year > new Date().getFullYear() + 2)) {
    errs.push({ field: "year", message: "Year looks out of range", severity: "warning" });
  }
  if (!row.clientRef && !row.clientEmail && !row.clientPhone && !row.clientName) {
    errs.push({ field: "clientRef", message: "No owner reference: vehicle will not be linked to a client", severity: "warning" });
  }
  if (!vin && !row.make && !row.model) {
    errs.push({ field: "make", message: "Vehicle needs a VIN or make/model", severity: "error" });
  }
  return errs;
}
