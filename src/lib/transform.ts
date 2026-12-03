import type { ColumnMapping, FieldDef, IndexedRow, MappedRow, RawRow, TransformId } from "./types";

export interface TransformOpts {
  constant?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

function validYmd(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function parsePhone(v: string): string {
  const main = v.split(/\s*(?:x|ext\.?|extension|#)\s*\d+\s*$/i)[0];
  const digits = main.replace(/\D/g, "");
  if (!digits) return v;
  if (digits.length === 11 && digits.startsWith("1")) return digits.slice(1);
  if (main.trim().startsWith("+")) return `+${digits}`;
  return digits;
}

export function parseNumber(v: string): number | null {
  let s = v.replace(/[$€£\s,]/g, "");
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (/^-?\d*\.?\d+%$/.test(s)) s = s.slice(0, -1);
  if (s.endsWith("-") && /^\d/.test(s)) {
    neg = true;
    s = s.slice(0, -1);
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

export function parseDate(v: string): string | null {
  const s = v.trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    return validYmd(y, mo, d) ? iso(y, mo, d) : null;
  }
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:\s.*)?$/);
  if (m) {
    let [a, b, y] = [+m[1], +m[2], +m[3]];
    if (m[3].length === 2) y += y < 50 ? 2000 : 1900;
    if (a > 12 && b <= 12) [a, b] = [b, a];
    return validYmd(y, a, b) ? iso(y, a, b) : null;
  }
  if (/^\d{1,6}(\.\d+)?$/.test(s)) {
    const serial = Math.floor(Number(s));
    if (serial < 1 || serial > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
    return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  if (!/[a-z]/i.test(s)) return null;
  const t = Date.parse(s);
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  return iso(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

const TRUE = new Set(["yes", "y", "1", "true", "t", "x", "on", "✓", "fleet"]);
const FALSE = new Set(["no", "n", "0", "false", "f", "off", "", "retail"]);

export function parseBool(v: string): boolean | null {
  const s = v.trim().toLowerCase();
  if (TRUE.has(s)) return true;
  if (FALSE.has(s)) return false;
  return null;
}

export const titleCase = (v: string) =>
  v.toLowerCase().replace(/(^|[\s\-'’./])([a-z])/g, (_, p: string, c: string) => p + c.toUpperCase());

const HONORIFICS = /^(mr|mrs|ms|miss|dr|prof)\.?$/i;
const SUFFIXES = /^(jr|sr|ii|iii|iv|v|md|phd|esq)\.?$/i;

export function splitName(v: string): { first: string; last: string } {
  const s = v.trim().replace(/\s+/g, " ");
  if (s.includes(",")) {
    const [last, ...rest] = s.split(",").map((p) => p.trim());
    const first = rest.join(" ").trim();
    if (first && !SUFFIXES.test(first)) return { first, last };
  }
  const tokens = s.split(" ").filter((t) => !HONORIFICS.test(t));
  if (tokens.length <= 1) return { first: tokens[0] ?? "", last: "" };
  let lastIdx = tokens.length - 1;
  if (SUFFIXES.test(tokens[lastIdx]) && lastIdx > 1) lastIdx--;
  return { first: tokens.slice(0, lastIdx).join(" "), last: tokens.slice(lastIdx).join(" ") };
}

const MULTI_MAKES = ["land rover", "mercedes benz", "mercedes-benz", "alfa romeo", "aston martin", "rolls royce", "rolls-royce"];
const MAX_YEAR = new Date().getFullYear() + 1;

export function parseVehicle(v: string): { year: string; make: string; model: string } {
  const tokens = v.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  let year = "";
  const yi = tokens.findIndex((t) => {
    const m = t.match(/^'?(\d{2}|\d{4})$/);
    if (!m) return false;
    if (m[1].length === 4) return +m[1] >= 1900 && +m[1] <= MAX_YEAR;
    return t.startsWith("'") || tokens.indexOf(t) === 0;
  });
  if (yi >= 0) {
    const raw = tokens.splice(yi, 1)[0].replace("'", "");
    const n = +raw;
    year = raw.length === 4 ? raw : String(n + (n <= MAX_YEAR % 100 ? 2000 : 1900));
  }
  const rest = tokens.join(" ");
  const multi = MULTI_MAKES.find((mk) => rest.toLowerCase().startsWith(mk + " ") || rest.toLowerCase() === mk);
  const makeLen = multi ? multi.split(" ").length : 1;
  return { year, make: tokens.slice(0, makeLen).join(" "), model: tokens.slice(makeLen).join(" ") };
}

export function applyTransform(id: TransformId, value: string, opts: TransformOpts = {}): string {
  if (id === "constant") return opts.constant ?? "";
  const v = (value ?? "").trim();
  if (!v) return "";
  switch (id) {
    case "none":
      return value;
    case "trim":
    case "concat":
      return v.replace(/\s+/g, " ");
    case "upper":
      return v.toUpperCase();
    case "lower":
      return v.toLowerCase();
    case "title":
      return titleCase(v);
    case "email":
      return v.toLowerCase().replace(/^mailto:/, "");
    case "phone":
      return parsePhone(v);
    case "number": {
      const n = parseNumber(v);
      return n === null ? v : String(n);
    }
    case "int": {
      const n = parseNumber(v);
      return n === null ? v : String(Math.round(n));
    }
    case "bool": {
      const b = parseBool(v);
      return b === null ? v : String(b);
    }
    case "date":
      return parseDate(v) ?? v;
    case "first_name":
      return splitName(v).first;
    case "last_name":
      return splitName(v).last;
    case "vehicle_year":
      return parseVehicle(v).year;
    case "vehicle_make":
      return parseVehicle(v).make;
    case "vehicle_model":
      return parseVehicle(v).model;
  }
}

function typed(field: FieldDef, v: string): string | number | boolean | null {
  if (!v.trim()) return null;
  switch (field.type) {
    case "int":
    case "decimal":
      return parseNumber(v) ?? v;
    case "boolean":
      return parseBool(v) ?? v;
    case "enum": {
      const s = v.trim().toLowerCase();
      return field.enumValues?.find((e) => e.toLowerCase() === s) ?? v;
    }
    default:
      return v;
  }
}

function rawValue(row: RawRow, m: ColumnMapping): string {
  if (m.transform === "concat") return (m.sources ?? []).map((s) => (row[s] ?? "").trim()).filter(Boolean).join(" ");
  if (m.transform === "constant" || !m.source) return "";
  return row[m.source] ?? "";
}

export function mapRow(row: RawRow, mappings: Map<string, ColumnMapping>, fields: FieldDef[]): MappedRow {
  const out: MappedRow = {};
  for (const f of fields) {
    const m = mappings.get(f.key);
    if (!m) {
      out[f.key] = null;
      continue;
    }
    let v = applyTransform(m.transform, rawValue(row, m), m);
    if (!v.trim() && m.constant) v = applyTransform(m.transform === "constant" ? "trim" : m.transform, m.constant);
    out[f.key] = typed(f, v);
  }
  return out;
}

export function applyMappings(rows: RawRow[], mappings: ColumnMapping[], fields: FieldDef[]): IndexedRow[] {
  const byField = new Map(mappings.map((m) => [m.field, m]));
  return rows.map((row, index) => ({ index, data: mapRow(row, byField, fields) }));
}
