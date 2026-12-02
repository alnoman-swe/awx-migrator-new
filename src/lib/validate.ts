import { parseDate } from "./transform";
import type { CellError, EntityMeta, FieldDef, IndexedRow, MappedRow } from "./types";

export type RowValidator = (row: MappedRow) => Omit<CellError, "row">[];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;
const MAX_VEHICLE_YEAR = () => new Date().getFullYear() + 1;
const LINE_FIELD = /^(item|line|service|labor|material|part|qty|quantity|hours|rate|unit|price|cost|discount|sku)/i;

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export function closest(value: string, options: string[]): string | undefined {
  const v = value.toLowerCase();
  let best: string | undefined;
  let bestD = Infinity;
  for (const o of options) {
    const ol = o.toLowerCase();
    const d = ol.startsWith(v) || v.startsWith(ol) ? 0.5 : levenshtein(v, ol);
    if (d < bestD) [best, bestD] = [o, d];
  }
  return best && bestD <= Math.max(2, Math.ceil(v.length / 2)) ? best : undefined;
}

function checkField(f: FieldDef, v: string | number | boolean): Omit<CellError, "row" | "field"> | null {
  const err = (message: string) => ({ message, severity: "error" as const });
  const warn = (message: string) => ({ message, severity: "warning" as const });
  switch (f.type) {
    case "int":
    case "decimal": {
      if (typeof v !== "number" || !Number.isFinite(v)) return err(`"${v}" is not a number`);
      if (f.type === "int" && !Number.isInteger(v)) return err(`${v} is not a whole number`);
      if (f.maxValue !== undefined && Math.abs(v) > f.maxValue) return err(`${v} exceeds the max of ${f.maxValue}`);
      if (/year$/i.test(f.key) && f.type === "int" && (v < 1900 || v > MAX_VEHICLE_YEAR()))
        return err(`Year ${v} must be between 1900 and ${MAX_VEHICLE_YEAR()}`);
      return null;
    }
    case "boolean":
      return typeof v === "boolean" ? null : err(`"${v}" is not yes/no`);
    case "date": {
      const m = typeof v === "string" ? v.match(ISO_DATE) : null;
      if (!m || !parseDate(m[0])) return err(`"${v}" is not a valid date (use YYYY-MM-DD)`);
      const y = +m[1];
      if (y < 1900 || y > 2100) return err(`Date ${v} is outside 1900-2100`);
      return null;
    }
    case "email":
      return EMAIL.test(String(v)) ? null : err(`"${v}" is not a valid email`);
    case "phone": {
      const s = String(v);
      const digits = s.replace(/\D/g, "").length;
      if (digits < 7 || digits > 15) return err(`"${v}" is not a valid phone number`);
      if (!s.startsWith("+") && digits !== 10) return warn(`"${v}" is not a 10-digit US number`);
      return null;
    }
    case "enum": {
      const opts = f.enumValues ?? [];
      if (opts.includes(String(v))) return null;
      const hint = closest(String(v), opts);
      return err(`"${v}" is not allowed${hint ? ` — did you mean "${hint}"?` : ""} (${opts.join(", ")})`);
    }
    default:
      return null;
  }
}

export function validateRows(
  meta: EntityMeta,
  rows: IndexedRow[],
  rowValidator?: RowValidator,
  headerFields?: string[],
): CellError[] {
  const errors: CellError[] = [];
  const { legacyKey, groupBy } = meta;
  const seen = new Map<string, number>();
  const groups = new Map<string, IndexedRow>();
  const headers = groupBy
    ? meta.fields.filter((f) => (headerFields ? headerFields.includes(f.key) : f.key !== groupBy && !LINE_FIELD.test(f.key)))
    : [];

  for (const r of rows) {
    for (const f of meta.fields) {
      const v = r.data[f.key];
      if (v === null || v === undefined || v === "") {
        if (f.required) errors.push({ row: r.index, field: f.key, message: `${f.label} is required`, severity: "error" });
        continue;
      }
      const e = checkField(f, v);
      if (e) errors.push({ row: r.index, field: f.key, ...e });
      if (f.max !== undefined && typeof v === "string" && v.length > f.max)
        errors.push({ row: r.index, field: f.key, message: `Too long (${v.length}/${f.max} chars)`, severity: "error" });
    }
    if (rowValidator) for (const e of rowValidator(r.data)) errors.push({ row: r.index, ...e });

    if (legacyKey && groupBy !== legacyKey) {
      const id = r.data[legacyKey];
      if (id !== null && id !== undefined && id !== "") {
        const key = String(id).trim().toLowerCase();
        const first = seen.get(key);
        if (first === undefined) seen.set(key, r.index);
        else
          errors.push({ row: r.index, field: legacyKey, message: `Duplicate id "${id}" (same as row ${first + 1})`, severity: "error" });
      }
    }

    if (groupBy) {
      const g = r.data[groupBy];
      if (g === null || g === undefined || g === "") continue;
      const key = String(g).trim();
      const head = groups.get(key);
      if (!head) {
        groups.set(key, r);
        continue;
      }
      for (const f of headers) {
        const a = head.data[f.key];
        const b = r.data[f.key];
        if (b !== null && b !== undefined && b !== "" && a !== b)
          errors.push({
            row: r.index,
            field: f.key,
            message: `Differs from row ${head.index + 1} of ${key} ("${a ?? ""}"); the first row's value is used`,
            severity: "warning",
          });
      }
    }
  }
  return errors;
}

export function summarizeErrors(errors: CellError[]): Record<string, { error: number; warning: number; rows: number }> {
  const out: Record<string, { error: number; warning: number; rows: number }> = {};
  const rowSets = new Map<string, Set<number>>();
  for (const e of errors) {
    const s = (out[e.field] ??= { error: 0, warning: 0, rows: 0 });
    s[e.severity]++;
    let set = rowSets.get(e.field);
    if (!set) rowSets.set(e.field, (set = new Set()));
    set.add(e.row);
  }
  for (const [f, set] of rowSets) out[f].rows = set.size;
  return out;
}
