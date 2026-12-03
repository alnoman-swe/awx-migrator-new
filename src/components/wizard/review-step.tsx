"use client";

import clsx from "clsx";
import { Ban, Download, RotateCcw, Search } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { toCsv } from "@/lib/csv";
import type { RowResult } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useImport } from "@/store/import-store";
import { BulkActions } from "./bulk-actions";
import { fmt, useErrorIndex, useMeta } from "./derive";
import { download } from "./download";
import { ErrorSummary } from "./error-summary";
import { FixWithClaude } from "./fix-with-claude";
import { FormulaBar } from "./formula-bar";
import { show } from "./grid-cell";
import { ReviewGrid, type Active } from "./review-grid";
import { StepFooter } from "./step-footer";

type Mode = "all" | "errors" | "warnings" | "db" | "excluded";

export function ReviewStep() {
  const meta = useMeta();
  const fields = meta.fields;
  const s = useImport();
  const idx = useErrorIndex();
  const [mode, setMode] = useState<Mode>("all");
  const [query, setQuery] = useState("");
  const search = useDeferredValue(query.trim().toLowerCase());
  const [fieldFilter, setFieldFilter] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [active, setActive] = useState<Active | null>(null);

  const excluded = useMemo(() => new Set(s.excluded), [s.excluded]);
  const dbErrors = useMemo(() => {
    const m = new Map<number, RowResult>();
    for (const r of s.dryRun?.results ?? []) if (r.status === "error") m.set(r.index, r);
    return m;
  }, [s.dryRun]);

  const visible = useMemo(() => {
    const out: number[] = [];
    for (const r of s.rows) {
      const i = r.index;
      if (mode === "excluded" ? !excluded.has(i) : mode !== "all" && excluded.has(i)) continue;
      if (mode === "errors" && !idx.errorRows.has(i)) continue;
      if (mode === "warnings" && !idx.warningRows.has(i)) continue;
      if (mode === "db" && !dbErrors.has(i)) continue;
      if (fieldFilter && !idx.byRow.get(i)?.has(fieldFilter)) continue;
      if (search && !fields.some((f) => show(r.data[f.key] ?? null).toLowerCase().includes(search))) continue;
      out.push(i);
    }
    return out;
  }, [s.rows, mode, excluded, idx, dbErrors, fieldFilter, search, fields]);

  useEffect(() => {
    if (!s.focus || !s.rows.length) return;
    const { row, field } = s.focus;
    setMode("all");
    setFieldFilter(null);
    setQuery("");
    setActive({ pos: row, col: Math.max(0, fields.findIndex((f) => f.key === field)) });
    s.setFocus(null);
  }, [s.focus, s.rows.length, fields, s]);

  const scope = selected.size ? [...selected] : visible;
  const scopeLabel = selected.size ? `${fmt(selected.size)} selected rows` : `${fmt(visible.length)} shown rows`;
  const activeRow = active ? visible[active.pos] : undefined;
  const activeField = active ? fields[active.col] : undefined;

  function exportErrors() {
    const label = Object.fromEntries(fields.map((f) => [f.key, f.label]));
    download(
      `${s.entity}-errors.csv`,
      toCsv(s.errors.map((e) => ({ row: e.row + 2, field: label[e.field] ?? e.field, severity: e.severity, message: e.message, value: show(s.rows[e.row]?.data[e.field] ?? null) }))),
    );
  }

  const tabs: [Mode, string, number][] = [
    ["all", "All", s.rows.length],
    ["errors", "Errors", idx.errorRows.size],
    ["warnings", "Warnings", idx.warningRows.size],
    ...(dbErrors.size ? ([["db", "Dry-run errors", dbErrors.size]] as [Mode, string, number][]) : []),
    ...(excluded.size ? ([["excluded", "Excluded", excluded.size]] as [Mode, string, number][]) : []),
  ];

  return (
    <>
      <div className="mx-auto flex w-full max-w-[1400px] flex-1 gap-4 p-4" style={{ height: "calc(100vh - 210px)", minHeight: 480 }}>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-line bg-surface p-0.5" role="tablist" aria-label="Row filter">
              {tabs.map(([m, label, n]) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => { setMode(m); setActive(null); }}
                  className={clsx("rounded px-2.5 py-1 text-xs font-medium focus-ring", mode === m ? "bg-surface-2 text-fg" : "text-muted hover:text-fg")}
                >
                  {label} <span className={clsx("tnum", m === "errors" || m === "db" ? n && "text-danger" : m === "warnings" ? n && "text-warning" : "text-faint")}>{fmt(n)}</span>
                </button>
              ))}
            </div>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search all cells" className="pl-7" aria-label="Search rows" />
            </div>
            {fieldFilter && (
              <Button size="sm" variant="ghost" onClick={() => setFieldFilter(null)}>
                Clear column filter
              </Button>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {selected.size > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button>
              )}
              <BulkActions fields={fields} target={scope} targetLabel={scopeLabel} />
              {mode === "excluded" ? (
                <Button size="sm" icon={<RotateCcw />} disabled={!scope.length} onClick={() => { s.setExcluded(scope, false); setSelected(new Set()); }}>
                  Include {selected.size ? "selected" : "all"}
                </Button>
              ) : !selected.size && idx.errorRows.size > 0 ? (
                <Button size="sm" icon={<Ban />} onClick={() => s.setExcluded([...idx.errorRows], true)} title="Leave every row that still has errors out of this import. Undo from the Excluded tab.">
                  Exclude {fmt(idx.errorRows.size)} error {idx.errorRows.size === 1 ? "row" : "rows"}
                </Button>
              ) : (
                <Button size="sm" icon={<Ban />} disabled={!selected.size} onClick={() => { s.setExcluded([...selected], true); setSelected(new Set()); }}>
                  Exclude selected
                </Button>
              )}
              <FixWithClaude fields={fields} candidates={scope} idx={idx} />
              <Button size="sm" variant="ghost" icon={<Download />} disabled={!s.errors.length} onClick={exportErrors}>
                Errors CSV
              </Button>
            </div>
          </div>
          <FormulaBar row={activeRow} field={activeField} error={activeRow !== undefined && activeField ? idx.byRow.get(activeRow)?.get(activeField.key) : undefined} dbError={activeRow !== undefined ? dbErrors.get(activeRow) : undefined} />
          <ReviewGrid
            fields={fields}
            visible={visible}
            idx={idx}
            excluded={excluded}
            selected={selected}
            onSelect={(rows, on) => setSelected((cur) => {
              const next = new Set(cur);
              for (const r of rows) on ? next.add(r) : next.delete(r);
              return next;
            })}
            active={active}
            setActive={setActive}
            fieldFilter={fieldFilter}
            onFieldFilter={setFieldFilter}
          />
          {!visible.length && <p className="text-center text-xs text-muted">No rows match this filter.</p>}
        </div>
        <aside className="hidden w-72 shrink-0 flex-col overflow-hidden rounded-lg border border-line bg-surface xl:flex">
          <div className="border-b border-line px-3 py-2.5">
            <h2 className="text-[13px] font-semibold">Issues by field</h2>
            <p className="text-[11px] text-muted">Click a field to show only its rows.</p>
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            <ErrorSummary fields={fields} errors={s.errors} active={fieldFilter} onPick={(f) => { setFieldFilter(f); setActive(null); }} />
          </div>
        </aside>
      </div>
      <StepFooter
        onBack={() => s.setStep(1)}
        onNext={() => s.setStep(3)}
        nextLabel="Dry run"
      >
        <span className="text-xs text-muted">
          {fmt(s.rows.length - excluded.size)} rows to import
          {idx.errorRows.size > 0 && <span className="text-danger">, {fmt(idx.errorRows.size)} with errors (fix, exclude, or skip them at commit)</span>}
          {Object.keys(s.edits).length > 0 && <span>, {fmt(Object.keys(s.edits).length)} {Object.keys(s.edits).length === 1 ? "row" : "rows"} edited</span>}
        </span>
      </StepFooter>
    </>
  );
}
