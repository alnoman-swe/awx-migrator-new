import { z } from "zod";
import type { EntityMeta, MappedRow } from "@/lib/types";
import { askStructured } from "./client";
import { clip, fileData, fixSystemPrompt } from "./prompts";

export interface FixInputRow {
  index: number;
  data: MappedRow;
  errors: { field: string; message: string }[];
}

export interface FixSuggestion {
  index: number;
  field: string;
  value: string | number | boolean | null;
  reason: string;
}

const Value = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const FixOutput = z.object({
  fixes: z.array(
    z.object({ index: z.number().int(), field: z.string(), value: Value, reason: z.string() }),
  ),
});
type FixOutput = z.infer<typeof FixOutput>;

export async function suggestFixes(meta: EntityMeta, rows: FixInputRow[]): Promise<FixSuggestion[]> {
  const payload = rows.map((r) => ({
    index: r.index,
    data: Object.fromEntries(
      Object.entries(r.data).map(([k, v]) => [k, typeof v === "string" ? clip(v, 500) : v]),
    ),
    errors: r.errors.map((e) => ({ field: e.field, message: clip(e.message, 300) })),
  }));
  const user = `Rows with validation errors:\n${fileData(payload)}\n\nReturn fixes only for fields you can correct with confidence.`;
  const out = await askStructured(fixSystemPrompt(meta), user, FixOutput);
  return sanitizeFixes(meta, rows, out);
}

export function sanitizeFixes(meta: EntityMeta, rows: FixInputRow[], out: FixOutput): FixSuggestion[] {
  const fields = new Map(meta.fields.map((f) => [f.key, f]));
  const byIndex = new Map(rows.map((r) => [r.index, r]));
  const seen = new Set<string>();
  const fixes: FixSuggestion[] = [];
  for (const f of out.fixes) {
    const row = byIndex.get(f.index);
    const def = fields.get(f.field);
    if (!row || !def) continue;
    if (f.value === null && def.required) continue;
    if (row.data[f.field] === f.value) continue;
    const key = `${f.index}:${f.field}`;
    if (seen.has(key)) continue;
    seen.add(key);
    fixes.push({ index: f.index, field: f.field, value: f.value, reason: clip(f.reason, 300) });
  }
  return fixes;
}
