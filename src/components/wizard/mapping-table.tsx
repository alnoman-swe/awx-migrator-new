"use client";

import clsx from "clsx";
import { CheckCircle2, CircleAlert, Info, Sparkles, X } from "lucide-react";
import { memo, useMemo } from "react";
import type { ColumnMapping, FieldDef, RawRow, TransformId } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/input";
import { defaultTransform } from "@/lib/automap";
import { isMapped } from "./derive";
import { TRANSFORMS } from "./transforms";

export function MappingTable({
  fields,
  headers,
  raw,
  mappings,
  aiFields,
  onChange,
}: {
  fields: FieldDef[];
  headers: string[];
  raw: RawRow[];
  mappings: ColumnMapping[];
  aiFields: string[];
  onChange: (m: ColumnMapping) => void;
}) {
  const samples = useMemo(() => {
    const out: Record<string, string[]> = {};
    for (const h of headers) {
      const vals: string[] = [];
      for (const r of raw) {
        const v = (r[h] ?? "").trim();
        if (v && !vals.includes(v)) vals.push(v);
        if (vals.length === 3) break;
      }
      out[h] = vals;
    }
    return out;
  }, [headers, raw]);

  const sourceOptions = useMemo(
    () => headers.map((h) => ({ value: h, label: samples[h]?.length ? `${h}   (${samples[h][0].slice(0, 28)})` : `${h}   (empty)` })),
    [headers, samples],
  );
  const byField = new Map(mappings.map((m) => [m.field, m]));
  const ai = new Set(aiFields);

  return (
    <div role="table" aria-label="Field mapping" className="text-[13px]">
      <div role="row" className="hidden grid-cols-[minmax(180px,1.1fr)_minmax(200px,1.3fr)_minmax(150px,0.8fr)_minmax(140px,0.8fr)_28px] gap-3 border-b border-line bg-surface-2/60 px-4 py-2 text-xs font-medium text-muted md:grid">
        <span role="columnheader">Autoworx field</span>
        <span role="columnheader">From your column</span>
        <span role="columnheader">Clean up</span>
        <span role="columnheader">Default if empty</span>
        <span role="columnheader" className="sr-only">Status</span>
      </div>
      {fields.map((f) => (
        <MappingRow
          key={f.key}
          field={f}
          mapping={byField.get(f.key) ?? { field: f.key, source: null, transform: defaultTransform(f.type) }}
          sourceOptions={sourceOptions}
          samples={samples}
          ai={ai.has(f.key)}
          onChange={onChange}
        />
      ))}
    </div>
  );
}

const MappingRow = memo(function MappingRow({
  field: f,
  mapping: m,
  sourceOptions,
  samples,
  ai,
  onChange,
}: {
  field: FieldDef;
  mapping: ColumnMapping;
  sourceOptions: { value: string; label: string }[];
  samples: Record<string, string[]>;
  ai: boolean;
  onChange: (m: ColumnMapping) => void;
}) {
  const mapped = isMapped(m);
  const concat = m.transform === "concat";
  const constant = m.transform === "constant";
  const shown = concat ? (m.sources ?? []).flatMap((s) => samples[s]?.slice(0, 1) ?? []) : m.source ? samples[m.source] ?? [] : [];

  return (
    <div
      role="row"
      className={clsx(
        "grid grid-cols-1 gap-2 border-b border-line px-4 py-2.5 last:border-0 md:grid-cols-[minmax(180px,1.1fr)_minmax(200px,1.3fr)_minmax(150px,0.8fr)_minmax(140px,0.8fr)_28px] md:items-start md:gap-3",
        ai && "bg-info/5 shadow-[inset_3px_0_0] shadow-info",
        f.required && !mapped && "bg-danger/5",
      )}
    >
      <div role="cell" className="min-w-0 pt-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-medium">{f.label}</span>
          {f.required && <span className="text-danger" aria-label="required">*</span>}
          <span title={f.description + (f.example ? `\nExample: ${f.example}` : "")} className="text-faint hover:text-muted">
            <Info className="size-3.5" aria-label={f.description} />
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-faint">
          <span>{f.type}{f.max ? `, max ${f.max}` : ""}{f.maxValue ? `, max ${f.maxValue.toLocaleString()}` : ""}</span>
          {ai && <Badge tone="info"><Sparkles /> Claude, please review</Badge>}
        </div>
      </div>

      <div role="cell" className="min-w-0 space-y-1">
        {concat ? (
          <div className="flex flex-wrap items-center gap-1">
            {(m.sources ?? []).map((s) => (
              <button key={s} type="button" onClick={() => onChange({ ...m, sources: m.sources?.filter((x) => x !== s) })} className="inline-flex h-6 items-center gap-1 rounded border border-line bg-surface-2 px-1.5 text-xs hover:border-danger/50 focus-ring">
                {s} <X className="size-3" aria-label={`Remove ${s}`} />
              </button>
            ))}
            <Select aria-label={`Add column to ${f.label}`} value="" placeholder="Add column…" options={sourceOptions} onChange={(v) => v && onChange({ ...m, sources: [...(m.sources ?? []), v] })} className="min-w-[140px] flex-1" />
          </div>
        ) : (
          <Select
            aria-label={`Source column for ${f.label}`}
            value={m.source ?? ""}
            disabled={constant}
            placeholder={constant ? "Not used" : "Leave unmapped"}
            options={sourceOptions}
            onChange={(v) => onChange({ ...m, source: v || null })}
          />
        )}
        {shown.length > 0 && (
          <p className="truncate text-[11px] text-muted" title={shown.join(", ")}>
            {shown.map((v, i) => (
              <span key={i} className="mr-1.5 rounded bg-surface-2 px-1 py-px">{v}</span>
            ))}
          </p>
        )}
      </div>

      <div role="cell">
        <Select
          aria-label={`Clean-up for ${f.label}`}
          value={m.transform}
          options={TRANSFORMS}
          onChange={(v) => onChange({ ...m, transform: v as TransformId, sources: v === "concat" ? m.sources ?? (m.source ? [m.source] : []) : m.sources })}
        />
      </div>

      <div role="cell">
        {f.enumValues ? (
          <Select aria-label={`Default for ${f.label}`} value={m.constant ?? ""} placeholder="No default" options={f.enumValues.map((e) => ({ value: e, label: e }))} onChange={(v) => onChange({ ...m, constant: v || undefined })} />
        ) : (
          <Input aria-label={`Default for ${f.label}`} value={m.constant ?? ""} placeholder={constant ? "Value for every row" : "No default"} onChange={(e) => onChange({ ...m, constant: e.target.value || undefined })} />
        )}
      </div>

      <div role="cell" className="hidden pt-1.5 md:block">
        {mapped ? (
          <CheckCircle2 className="size-4 text-success" aria-label="Mapped" />
        ) : f.required ? (
          <CircleAlert className="size-4 text-danger" aria-label="Required field not mapped" />
        ) : null}
      </div>
    </div>
  );
});
