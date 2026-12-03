import { parseBool, parseDate, parseNumber } from "./transform";
import type { ColumnMapping, FieldDef, FieldType, RawRow, TransformId } from "./types";

const THRESHOLD = 0.55;
const SYNONYMS: Record<string, string> = {
  cust: "customer",
  client: "customer",
  num: "number",
  no: "number",
  nbr: "number",
  "#": "number",
  tel: "phone",
  telephone: "phone",
  mobile: "phone",
  cell: "phone",
  mail: "email",
  amt: "amount",
  qty: "quantity",
  desc: "description",
  addr: "address",
  zipcode: "zip",
  postal: "zip",
  inv: "invoice",
  yr: "year",
  dt: "date",
  fname: "first",
  lname: "last",
  surname: "last",
};
const STOP = new Set(["the", "of", "a", "an"]);
const FULL_NAME = new Set(["name", "customer", "customername", "fullname", "client", "clientname", "contact", "contactname", "owner", "ownername"]);
const VEHICLE = new Set(["vehicle", "yearmakemodel", "ymm", "car", "vehicledescription", "vehicleinfo", "vehiclename"]);

export const normalize = (s: string) =>
  s.toLowerCase().replace(/#/g, "number").replace(/%/g, "percent").replace(/[^a-z0-9]/g, "");

export function tokens(s: string): string[] {
  return s
    .replace(/#/g, " # ")
    .replace(/%/g, " percent ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9#]+/)
    .filter((t) => t && !STOP.has(t))
    .map((t) => SYNONYMS[t] ?? t);
}

function dice(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const sb = new Set(b);
  const hits = new Set(a.filter((t) => sb.has(t))).size;
  return (2 * hits) / (new Set(a).size + sb.size);
}

export function scoreHeader(header: string, f: FieldDef): number {
  const h = normalize(header);
  if (!h) return 0;
  const aliases = f.aliases ?? [];
  if (aliases.some((a) => normalize(a) === h)) return 1;
  if (normalize(f.key) === h || normalize(f.label) === h) return 0.98;
  const ht = tokens(header);
  let best = 0;
  for (const c of [f.key, f.label, ...aliases]) {
    const ct = tokens(c);
    if (ht.join("") === ct.join("")) return 0.95;
    best = Math.max(best, dice(ht, ct) * 0.9);
    const n = normalize(c);
    if (n.length >= 4 && h.length >= 4 && (h.includes(n) || n.includes(h))) best = Math.max(best, 0.6);
  }
  return best;
}

export function fitsSample(type: FieldType, values: string[]): number {
  const vals = values.map((v) => v?.trim()).filter(Boolean);
  if (!vals.length) return 1;
  const ok = (fn: (v: string) => boolean) => vals.filter(fn).length / vals.length;
  switch (type) {
    case "int":
    case "decimal":
      return ok((v) => parseNumber(v) !== null) >= 0.5 ? 1 : 0.6;
    case "date":
      return ok((v) => parseDate(v) !== null) >= 0.5 ? 1 : 0.6;
    case "email":
      return ok((v) => v.includes("@")) >= 0.5 ? 1 : 0.6;
    case "phone":
      return ok((v) => v.replace(/\D/g, "").length >= 7) >= 0.5 ? 1 : 0.6;
    case "boolean":
      return ok((v) => parseBool(v) !== null) >= 0.5 ? 1 : 0.6;
    default:
      return 1;
  }
}

export function defaultTransform(type: FieldType): TransformId {
  const map: Partial<Record<FieldType, TransformId>> = {
    phone: "phone",
    date: "date",
    decimal: "number",
    int: "int",
    boolean: "bool",
    email: "email",
  };
  return map[type] ?? "trim";
}

const findField = (fields: FieldDef[], re: RegExp) => fields.find((f) => re.test(f.key));

export function autoMap(headers: string[], fields: FieldDef[], sample: RawRow[] = []): ColumnMapping[] {
  const result = new Map<string, ColumnMapping>();
  const used = new Set<string>();
  const strong = (f: FieldDef | undefined) => !!f && headers.some((h) => scoreHeader(h, f) >= 0.9);
  const claimed = (h: string) => fields.some((f) => scoreHeader(h, f) >= 0.98);

  const first = findField(fields, /^first_?name$/i);
  const last = findField(fields, /^last_?name$/i);
  const fullName = headers.find((h) => FULL_NAME.has(normalize(h)));
  if (first && last && fullName && !strong(first) && !strong(last) && !claimed(fullName)) {
    result.set(first.key, { field: first.key, source: fullName, transform: "first_name" });
    result.set(last.key, { field: last.key, source: fullName, transform: "last_name" });
    used.add(fullName);
  }

  const parts = [
    [findField(fields, /year$/i), "vehicle_year"],
    [findField(fields, /make$/i), "vehicle_make"],
    [findField(fields, /model$/i), "vehicle_model"],
  ] as const;
  const vehicle = headers.find((h) => VEHICLE.has(normalize(h)) && !used.has(h));
  if (vehicle && parts.every(([f]) => f) && !parts.some(([f]) => strong(f)) && !claimed(vehicle)) {
    for (const [f, t] of parts) if (f) result.set(f.key, { field: f.key, source: vehicle, transform: t });
    used.add(vehicle);
  }

  const pairs: { h: string; f: FieldDef; s: number }[] = [];
  for (const h of headers) {
    if (used.has(h)) continue;
    const values = sample.map((r) => r[h] ?? "");
    for (const f of fields) {
      if (result.has(f.key)) continue;
      const s = scoreHeader(h, f);
      if (s >= THRESHOLD) pairs.push({ h, f, s: s * fitsSample(f.type, values) });
    }
  }
  pairs.sort((a, b) => b.s - a.s);
  for (const { h, f, s } of pairs) {
    if (s < THRESHOLD || used.has(h) || result.has(f.key)) continue;
    result.set(f.key, { field: f.key, source: h, transform: defaultTransform(f.type) });
    used.add(h);
  }

  return fields.map((f) => result.get(f.key) ?? { field: f.key, source: null, transform: defaultTransform(f.type) });
}
