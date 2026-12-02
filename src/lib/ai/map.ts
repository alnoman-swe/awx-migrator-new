import { z } from "zod";
import type { ColumnMapping, EntityMeta, RawRow } from "@/lib/types";
import { askStructured } from "./client";
import { TRANSFORM_IDS, clip, fileData, mapSystemPrompt } from "./prompts";

const MapOutput = z.object({
  mappings: z.array(
    z.object({
      field: z.string(),
      source: z.string().nullable(),
      sources: z.array(z.string()),
      transform: z.enum(TRANSFORM_IDS),
      constant: z.string().nullable(),
    }),
  ),
  notes: z.array(z.string()),
});
type MapOutput = z.infer<typeof MapOutput>;

export interface MapSuggestion {
  mappings: ColumnMapping[];
  notes: string[];
}

export async function suggestMapping(
  meta: EntityMeta,
  headers: string[],
  sample: RawRow[],
): Promise<MapSuggestion> {
  const rows = sample.slice(0, 8).map((r) =>
    Object.fromEntries(headers.map((h) => [h, clip(String(r[h] ?? ""))])),
  );
  const user = `Headers (copy exactly):\n${fileData(headers)}\n\nSample rows:\n${fileData(rows)}\n\nReturn the mapping for every target field of ${meta.key}.`;
  const out = await askStructured(mapSystemPrompt(meta), user, MapOutput);
  return sanitizeMapping(meta, headers, out);
}

export function sanitizeMapping(meta: EntityMeta, headers: string[], out: MapOutput): MapSuggestion {
  const headerSet = new Set(headers);
  const notes = out.notes.map((n) => clip(n, 500));
  const byField = new Map<string, ColumnMapping>();

  for (const m of out.mappings) {
    if (!meta.fields.some((f) => f.key === m.field)) {
      notes.push(`Ignored suggestion for unknown field "${clip(m.field, 60)}".`);
      continue;
    }
    if (byField.has(m.field)) continue;
    let source = m.source;
    if (source !== null && !headerSet.has(source)) {
      notes.push(`${m.field}: suggested column "${clip(source, 60)}" is not in the file; left unmapped.`);
      source = null;
    }
    const sources = m.sources.filter((s) => headerSet.has(s));
    let transform = m.transform;
    if (transform === "concat") {
      if (sources.length === 0) transform = "none";
      else source = null;
    }
    const constant = m.constant ?? undefined;
    if (transform === "constant") {
      source = null;
      if (constant === undefined) transform = "none";
    }
    const mapping: ColumnMapping = { field: m.field, source, transform };
    if (transform === "concat") mapping.sources = sources;
    if (constant !== undefined) mapping.constant = constant;
    byField.set(m.field, mapping);
  }

  const mappings = meta.fields.map(
    (f) => byField.get(f.key) ?? { field: f.key, source: null, transform: "none" as const },
  );
  return { mappings, notes };
}
