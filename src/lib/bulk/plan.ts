import { autoMap, fitsSample, scoreHeader } from "@/lib/automap";
import { parseNumber } from "@/lib/transform";
import { ENTITY_META } from "@/lib/entities/meta";
import type { ColumnMapping, EntityKey, MappedRow, RawRow } from "@/lib/types";

export interface Tab {
  name: string;
  headers: string[];
  rows: RawRow[];
}

export interface Step {
  id: string;
  tab: string;
  entity: EntityKey | null;
  note: string;
  headers: string[];
  rows: RawRow[];
  mappings: ColumnMapping[];
  /** Column holding each record's own legacy id (from the unmerged tab). */
  key: string | null;
  /** Tab whose rows were merged in as line items, and its (renamed) headers. */
  child?: string;
  childHeaders?: string[];
  /** Cell fixes and excluded rows made in the import wizard (row index → field → value). */
  edits?: Record<number, Record<string, MappedRow[string]>>;
  excluded?: number[];
}

const NAME_RULES: [RegExp, EntityKey | null][] = [
  [/summary|mapping|issue|readme|instruction|lookup|setting|^notes?$/i, null],
  [/invoice|estimate|quote|repair.?order|work.?order|\bro\b/i, "invoices"],
  [/payment/i, "payments"],
  [/vehicle|\bcars?\b/i, "vehicles"],
  [/client|customer/i, "clients"],
  [/lead/i, "leads"],
  [/vendor|supplier/i, "vendors"],
  [/labou?r/i, "labor"],
  [/service/i, "services"],
  [/material|part|inventory/i, "materials"],
];

const REF_TARGET: Record<string, EntityKey> = {
  clientRef: "clients",
  vehicleRef: "vehicles",
  serviceRef: "services",
  invoiceRef: "invoices",
};

const meta = (e: EntityKey) => ENTITY_META.find((m) => m.key === e)!;
const vals = (rows: RawRow[], h: string) => rows.map((r) => (r[h] ?? "").trim()).filter(Boolean);

export function classify(tab: Tab): { entity: EntityKey | null; note: string } {
  for (const [re, entity] of NAME_RULES) {
    if (re.test(tab.name)) return { entity, note: entity ? `Tab name looks like ${entity}` : "Reference tab, not data" };
  }
  let best: { entity: EntityKey | null; score: number } = { entity: null, score: 0 };
  for (const m of ENTITY_META) {
    const hits = m.fields.filter((f) => tab.headers.some((h) => scoreHeader(h, f) >= 0.9)).length;
    const score = hits / Math.min(m.fields.length, 6);
    if (score > best.score) best = { entity: m.key, score };
  }
  return best.score >= 0.5
    ? { entity: best.entity, note: `Columns look like ${best.entity}` }
    : { entity: null, note: "Could not tell what this tab holds; pick an entity" };
}

/** First column whose values are all present and unique: the tab's own id. */
export function idColumn(tab: Tab): string | null {
  for (const h of tab.headers.slice(0, 3)) {
    const v = vals(tab.rows, h);
    if (v.length === tab.rows.length && v.length > 0 && new Set(v).size === v.length) return h;
  }
  return null;
}

/** Column of `tab` whose values mostly appear in `ids`. */
export function refColumn(tab: Tab, ids: Set<string>, min = 0.9): string | null {
  let best: { h: string; r: number } | null = null;
  for (const h of tab.headers) {
    const v = vals(tab.rows, h);
    if (v.length < Math.max(1, tab.rows.length * 0.5)) continue;
    const r = v.filter((x) => ids.has(x)).length / v.length;
    if (r >= min && (!best || r > best.r)) best = { h, r };
  }
  return best?.h ?? null;
}

/** One row per child (line item) carrying its parent's columns; parents without children stay as one row. */
export function mergeChild(parent: Tab, child: Tab, parentId: string, childRef: string): Tab & { childHeaders: string[] } {
  const taken = new Set(parent.headers);
  const rename = new Map(child.headers.map((h) => [h, taken.has(h) ? `Line ${h}` : h]));
  const byParent = new Map<string, RawRow[]>();
  for (const r of child.rows) {
    const k = (r[childRef] ?? "").trim();
    byParent.set(k, [...(byParent.get(k) ?? []), r]);
  }
  const rows: RawRow[] = [];
  for (const p of parent.rows) {
    const kids = byParent.get((p[parentId] ?? "").trim()) ?? [];
    if (!kids.length) rows.push({ ...p });
    for (const k of kids) {
      const line: RawRow = {};
      for (const [h, v] of Object.entries(k)) line[rename.get(h) ?? h] = v;
      rows.push({ ...line, ...p });
    }
  }
  const childHeaders = child.headers.map((h) => rename.get(h)!);
  return { name: parent.name, headers: [...parent.headers, ...childHeaders], rows, childHeaders };
}

export function planTabs(tabs: Tab[]): Step[] {
  const cls = new Map(tabs.map((t) => [t.name, classify(t)]));
  const children = new Map<string, { child: Tab; parentId: string; ref: string }>();
  const skipped = new Map<string, string>();

  for (const parent of tabs.filter((t) => cls.get(t.name)!.entity === "invoices")) {
    const pid = idColumn(parent);
    if (!pid) continue;
    const ids = new Set(vals(parent.rows, pid));
    const kids = tabs
      .filter((t) => t !== parent && cls.get(t.name)!.entity === "invoices" && !children.has(t.name))
      .map((t) => ({ t, ref: refColumn(t, ids) }))
      .filter((k): k is { t: Tab; ref: string } => !!k.ref)
      .sort((a, b) => Number(/item|line/i.test(b.t.name)) - Number(/item|line/i.test(a.t.name)));
    kids.forEach((k, i) => {
      if (i === 0) children.set(parent.name, { child: k.t, parentId: pid, ref: k.ref });
      else skipped.set(k.t.name, `Detail of "${parent.name}"; line items come from "${kids[0].t.name}"`);
    });
  }
  const childNames = new Set([...children.values()].map((c) => c.child.name));

  const steps: Step[] = tabs
    .filter((t) => !childNames.has(t.name))
    .map((t, i) => {
      const c = cls.get(t.name)!;
      const kid = children.get(t.name);
      const data = kid ? mergeChild(t, kid.child, kid.parentId, kid.ref) : { ...t, childHeaders: undefined };
      const entity = skipped.has(t.name) ? null : c.entity;
      return {
        id: `${i}-${t.name}`,
        tab: t.name,
        entity,
        note: skipped.get(t.name) ?? (kid ? `${c.note}; line items from "${kid.child.name}"` : c.note),
        headers: data.headers,
        rows: data.rows,
        mappings: [],
        key: idColumn(t),
        child: kid?.child.name,
        childHeaders: data.childHeaders,
      };
    });
  return steps.map((s) => (s.entity ? { ...s, mappings: mapStep(s, s.entity, steps) } : s));
}

/** Heuristic map plus data-grounded fixes: own id column, references by value overlap, estimate type. */
export function mapStep(step: Step, entity: EntityKey, all: Step[], base?: ColumnMapping[]): ColumnMapping[] {
  const fields = meta(entity).fields;
  const tab: Tab = { name: step.tab, headers: step.headers, rows: step.rows };
  const out = new Map((base ?? autoMap(step.headers, fields, step.rows.slice(0, 20))).map((m) => [m.field, m]));
  const set = (field: string, source: string) => out.has(field) && out.set(field, { field, source, transform: "trim" });

  const sample = step.rows.slice(0, 200);
  for (const f of fields) {
    const m = out.get(f.key);
    if (!m?.source || m.transform === "first_name" || m.transform === "last_name") continue;
    const v = sample.map((r) => r[m.source!] ?? "");
    const numeric = v.filter((x) => x.trim()).every((x) => parseNumber(x) !== null);
    if (fitsSample(f.type, v) < 1 || (/Name$/.test(f.key) && numeric)) out.set(f.key, { ...m, source: null });
  }
  if (entity === "invoices") fixInvoiceLines(out, step);

  const own = meta(entity).legacyKey;
  if (own && step.key) set(own, step.key);

  for (const [field, target] of Object.entries(REF_TARGET)) {
    if (!out.has(field)) continue;
    const ids = new Set(all.filter((s) => s.entity === target && s !== step).flatMap((s) => idsOf(s)));
    const col = ids.size ? refColumn(tab, ids, 0.8) : null;
    if (col) set(field, col);
  }

  const type = out.get("type");
  if (entity === "invoices" && type && !type.source && /estim|quote/i.test(step.tab)) {
    out.set("type", { field: "type", source: null, transform: "constant", constant: "Estimate" });
  }
  return fields.map((f) => out.get(f.key)!);
}

/**
 * Shop column must match an existing board title, so a sheet's status goes to the free-form status label instead.
 * A priced line with a service but no part name is a service charge: price it as labor (hours = qty).
 */
function fixInvoiceLines(out: Map<string, ColumnMapping>, step: Step) {
  const src = (k: string) => out.get(k)?.source ?? null;
  const col = src("column");
  if (col) {
    out.set("column", { ...out.get("column")!, source: null });
    out.set("status", { field: "status", source: col, transform: "trim" });
  }
  if (src("materialName") || src("laborName") || !src("serviceName")) return;
  const mv = (from: string, to: string, transform: ColumnMapping["transform"]) => {
    const s = src(from);
    if (s && !src(to)) out.set(to, { field: to, source: s, transform });
    if (s) out.set(from, { ...out.get(from)!, source: null });
  };
  mv("materialSell", "laborRate", "number");
  mv("materialQty", "laborHours", "number");
  mv("materialCost", "laborRate", "number");
  const total = step.childHeaders?.find((h) => /total|amount|price/i.test(h));
  if (!src("laborRate") && total) out.set("laborRate", { field: "laborRate", source: total, transform: "number" });
  if (src("laborRate")) out.set("serviceName", { ...out.get("serviceName")!, constant: "General service" });
}

const idsOf = (s: Step) => (s.key ? vals(s.rows, s.key) : []);
