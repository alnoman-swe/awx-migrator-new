"use client";

import { Sparkles, Wand2, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { ColumnMapping, MappingTemplate } from "@/lib/types";
import { aiMap } from "@/lib/api-client";
import { autoMap } from "@/lib/automap";
import { applyMappings } from "@/lib/transform";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useImport } from "@/store/import-store";
import { AI_OFF_HINT, useAiEnabled } from "@/components/shell/use-meta";
import { isMapped, unmappedRequired, useMeta } from "./derive";
import { MappingTable } from "./mapping-table";
import { RawPreview } from "./raw-preview";
import { StepFooter } from "./step-footer";
import { TemplatesMenu } from "./templates-menu";

const same = (a?: ColumnMapping, b?: ColumnMapping) =>
  JSON.stringify([a?.source ?? null, a?.sources ?? [], a?.transform, a?.constant ?? ""]) ===
  JSON.stringify([b?.source ?? null, b?.sources ?? [], b?.transform, b?.constant ?? ""]);

export function MappingStep() {
  const meta = useMeta();
  const { toast } = useToast();
  const s = useImport();
  const [aiBusy, setAiBusy] = useState(false);
  const ai = useAiEnabled();

  const missing = unmappedRequired(meta.fields, s.mappings);
  const mappedKeys = meta.fields.filter((f) => isMapped(s.mappings.find((m) => m.field === f.key))).map((f) => f.key);
  const preview = useMemo(
    () => applyMappings(s.raw.slice(0, 5), s.mappings, meta.fields).map((r) => r.data),
    [s.raw, s.mappings, meta.fields],
  );

  function change(m: ColumnMapping) {
    const next = s.mappings.some((x) => x.field === m.field)
      ? s.mappings.map((x) => (x.field === m.field ? m : x))
      : [...s.mappings, m];
    s.setMappings(next, { fields: s.aiFields.filter((f) => f !== m.field), notes: s.aiNotes });
  }

  function merge(incoming: ColumnMapping[]) {
    const valid = incoming.filter(
      (m) =>
        meta.fields.some((f) => f.key === m.field) &&
        (!m.source || s.headers.includes(m.source)) &&
        (m.sources ?? []).every((x) => s.headers.includes(x)),
    );
    const next = [...s.mappings];
    const changed: string[] = [];
    for (const m of valid) {
      const i = next.findIndex((x) => x.field === m.field);
      if (same(next[i], m)) continue;
      changed.push(m.field);
      if (i >= 0) next[i] = m;
      else next.push(m);
    }
    return { next, changed };
  }

  async function mapWithClaude() {
    setAiBusy(true);
    try {
      const res = await aiMap(s.entity, s.headers, s.raw.slice(0, 8));
      const { next, changed } = merge(res.mappings);
      s.setMappings(next, { fields: changed, notes: res.notes });
      toast({
        title: changed.length ? `Claude changed ${changed.length} field(s)` : "Claude agrees with the current mapping",
        description: changed.length ? "Highlighted rows need your review." : undefined,
        tone: changed.length ? "info" : "success",
      });
    } catch (e) {
      toast({ title: "Claude mapping unavailable", description: `${(e as Error).message}. Map the remaining fields by hand.`, tone: "warning" });
    } finally {
      setAiBusy(false);
    }
  }

  function loadTemplate(t: MappingTemplate) {
    const { next } = merge(t.mappings);
    s.setMappings(next, { fields: [], notes: [] });
    toast({ title: `Applied template "${t.name}"`, tone: "success" });
  }

  return (
    <>
      <div className="mx-auto w-full max-w-[1400px] flex-1 space-y-4 p-4">
        <Card>
          <CardHeader
            title="Map your columns"
            description={`${mappedKeys.length} of ${meta.fields.length} fields mapped. Required fields need a column or a default. Try Auto-map first; Claude-changed fields are highlighted for review.`}
            actions={
              <>
                <TemplatesMenu entity={s.entity} mappings={s.mappings} headers={s.headers} onLoad={loadTemplate} />
                <Button size="sm" icon={<Wand2 />} onClick={() => s.setMappings(autoMap(s.headers, meta.fields, s.raw.slice(0, 20)), { fields: [], notes: [] })}>
                  Auto-map
                </Button>
                <Button size="sm" variant={ai ? "primary" : undefined} icon={<Sparkles />} loading={aiBusy} onClick={mapWithClaude} disabled={!ai}
                  title={ai ? "Send the headers and 8 sample rows to Claude for a suggested mapping. You review every change." : AI_OFF_HINT}>
                  {ai ? "Map with Claude" : "Map with Claude (off)"}
                </Button>
              </>
            }
          />
          {s.aiNotes.length > 0 && (
            <div className="flex items-start gap-3 border-b border-line bg-info/5 px-4 py-3 text-xs">
              <Sparkles className="mt-0.5 size-3.5 shrink-0 text-info" />
              <ul className="flex-1 list-disc space-y-0.5 pl-4 text-fg">
                {s.aiNotes.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
              <button type="button" aria-label="Dismiss notes" className="text-muted hover:text-fg focus-ring" onClick={() => s.patch({ aiNotes: [] })}>
                <X className="size-3.5" />
              </button>
            </div>
          )}
          {missing.length > 0 && (
            <div className="border-b border-line bg-danger/5 px-4 py-2 text-xs text-danger">
              Required and not mapped: {missing.map((f) => f.label).join(", ")}
            </div>
          )}
          <MappingTable fields={meta.fields} headers={s.headers} raw={s.raw} mappings={s.mappings} aiFields={s.aiFields} onChange={change} />
        </Card>

        <Card>
          <CardHeader title="Preview" description="First 5 rows as they will be imported, after clean-up." />
          {mappedKeys.length ? (
            <RawPreview
              headers={mappedKeys}
              rows={preview}
              labels={Object.fromEntries(meta.fields.map((f) => [f.key, f.label]))}
              highlight={new Set(s.aiFields)}
            />
          ) : (
            <p className="px-4 py-6 text-center text-xs text-muted">Map a field to see the preview.</p>
          )}
        </Card>
      </div>
      <StepFooter
        onBack={() => s.setStep(0)}
        onNext={() => s.setStep(2)}
        nextLabel="Review data"
        blocked={missing.length ? `Map ${missing.length} required field${missing.length > 1 ? "s" : ""} to continue` : null}
      />
    </>
  );
}
