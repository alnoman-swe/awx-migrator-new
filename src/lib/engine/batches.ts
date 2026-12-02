import type { IndexedRow } from "@/lib/types";

/** Groups rows by `groupBy` (first-appearance order); rows without a key are their own group. */
export function groupRows(rows: IndexedRow[], groupBy?: string): IndexedRow[][] {
  if (!groupBy) return rows.map((r) => [r]);
  const groups = new Map<string, IndexedRow[]>();
  for (const r of rows) {
    const v = r.data[groupBy];
    const key = v === null || v === undefined || v === "" ? `\u0000${r.index}` : String(v);
    const g = groups.get(key);
    if (g) g.push(r);
    else groups.set(key, [r]);
  }
  return [...groups.values()];
}

/** Packs whole groups into batches of ~size rows; a group larger than size gets its own batch. */
export function makeBatches(rows: IndexedRow[], size: number, groupBy?: string): IndexedRow[][] {
  const batches: IndexedRow[][] = [];
  let cur: IndexedRow[] = [];
  for (const g of groupRows(rows, groupBy)) {
    if (cur.length && cur.length + g.length > size) {
      batches.push(cur);
      cur = [];
    }
    cur.push(...g);
  }
  if (cur.length) batches.push(cur);
  return batches;
}
