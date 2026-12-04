import { RowError, type ErrorPolicy, type IndexedRow, type RowResult } from "@/lib/types";
import { attemptBatch, CompanyScopeError, type AttemptEnv, type BatchBuffer } from "./attempt";
import { groupRows } from "./batches";
import { translateError } from "./errors";

export class FatalError extends Error {}

export interface ProcessOptions {
  policy: ErrorPolicy;
  groupBy?: string;
  onCommit(buffer: BatchBuffer): Promise<void>;
}

export interface ProcessResult {
  results: RowResult[];
  halted: boolean;
}

const errorsFor = (rows: IndexedRow[], message: string, field?: string): RowResult[] =>
  rows.map((r) => ({ index: r.index, status: "error", message, field }));

function groupOf(rows: IndexedRow[], index: number, groupBy?: string): IndexedRow[] {
  const row = rows.find((r) => r.index === index);
  if (!row) return [];
  const key = groupBy ? row.data[groupBy] : null;
  if (key === null || key === undefined || key === "") return [row];
  return rows.filter((r) => r.data[groupBy!] === key);
}

/**
 * Imports one batch. A RowError excludes that row's whole group and retries; an unknown DB error
 * re-runs the batch group-by-group to pinpoint the culprit. `stop` halts at the first bad row.
 */
export async function processBatch(env: AttemptEnv, rows: IndexedRow[], opts: ProcessOptions): Promise<ProcessResult> {
  const results: RowResult[] = [];
  let pending = rows;
  while (pending.length) {
    const r = await attemptBatch(env, pending);
    if (r.ok) {
      await opts.onCommit(r.buffer);
      results.push(...r.results);
      return { results, halted: false };
    }
    const err = r.error;
    if (err instanceof CompanyScopeError) throw new FatalError(err.message);
    const bad = err instanceof RowError ? groupOf(pending, err.index, opts.groupBy) : [];
    if (err instanceof RowError && bad.length) {
      const blame = bad.length > 1 ? ` (row ${err.index + 1} of this group)` : "";
      results.push(...errorsFor(bad, err.message + blame, err.field));
      if (opts.policy === "stop") return { results, halted: true };
      pending = pending.filter((p) => !bad.includes(p));
      continue;
    }
    const f = translateError(err);
    if (f.fatal) throw new FatalError(f.message);
    const groups = groupRows(pending, opts.groupBy);
    if (groups.length === 1) {
      results.push(...errorsFor(pending, f.message, f.field));
      return { results, halted: opts.policy === "stop" };
    }
    for (const g of groups) {
      const sub = await processBatch(env, g, opts);
      results.push(...sub.results);
      if (sub.halted) return { results, halted: true };
    }
    return { results, halted: false };
  }
  return { results, halted: false };
}
