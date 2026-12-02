"use client";

import clsx from "clsx";
import { Check, Info } from "lucide-react";
import { isStale, STEPS, useImport } from "@/store/import-store";
import { fmt, reachable, nRows, unmappedRequired, useErrorIndex, useMeta } from "./derive";

const HELP = [
  "Drop the CSV or Excel export from the old shop software. Nothing is sent to the database yet.",
  "Tell the migrator which of your columns feeds each Autoworx field. Auto-map guesses from header names; load a saved template, or ask Claude if headers are unusual.",
  "Red cells will fail. Click a cell to edit it, use Bulk edit for many rows, exclude rows you don't want, or let Claude propose fixes. Warnings are fine to import.",
  "Runs the real import inside a transaction and rolls it back. You see exact database errors, and nothing is saved.",
  "Writes the rows for real, in batches. Every run is recorded and can be rolled back from Run history.",
];

export function Stepper() {
  const s = useImport();
  const meta = useMeta();
  const idx = useErrorIndex();
  const max = reachable(s);
  const missing = unmappedRequired(meta.fields, s.mappings).length;

  const notes: (string | null)[] = [
    s.raw.length ? `${fmt(s.raw.length)} rows` : "No file yet",
    s.raw.length
      ? missing
        ? `${missing} required unmapped`
        : `${s.mappings.filter((m) => m.source || m.sources?.length || m.transform === "constant").length}/${meta.fields.length} fields mapped`
      : null,
    s.rows.length ? (idx.errorCount ? `${nRows(idx.errorRows.size)} with errors` : "No blocking errors") : null,
    s.dryRun ? (isStale(s) ? "Data changed, re-run" : `${nRows(s.dryRun.counts.error)} failed`) : null,
    s.commit ? `${fmt(s.commit.counts.created + s.commit.counts.updated)} written` : null,
  ];
  const warn = [false, missing > 0, idx.errorCount > 0, isStale(s) || (s.dryRun?.counts.error ?? 0) > 0, false];

  return (
    <nav aria-label="Import steps" className="border-b border-line bg-surface">
      <ol className="mx-auto flex max-w-[1400px] overflow-x-auto px-4">
        {STEPS.map((label, i) => {
          const active = s.step === i;
          const done = i < s.step || (i === 4 && !!s.commit);
          const enabled = i <= max && !s.commit;
          return (
            <li key={label} className="flex min-w-[150px] flex-1">
              <button
                type="button"
                disabled={!enabled}
                onClick={() => s.setStep(i)}
                aria-current={active ? "step" : undefined}
                className={clsx(
                  "group relative flex w-full items-center gap-2.5 py-3 pr-4 text-left focus-ring disabled:cursor-not-allowed",
                  "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5",
                  active ? "after:bg-accent" : "after:bg-transparent",
                )}
              >
                <span
                  className={clsx(
                    "grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-semibold tnum",
                    active && "border-accent bg-accent text-accent-fg",
                    !active && done && "border-accent/40 bg-accent/10 text-accent",
                    !active && !done && "border-line-strong text-muted group-disabled:text-faint",
                  )}
                >
                  {done && !active ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className={clsx("block text-[13px] font-medium", enabled || active ? "text-fg" : "text-faint")}>
                    {label}
                  </span>
                  <span
                    className={clsx(
                      "block truncate text-[11px]",
                      warn[i] && notes[i] ? "text-warning" : "text-muted",
                    )}
                  >
                    {notes[i] ?? " "}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="mx-auto flex max-w-[1400px] items-start gap-2 border-t border-line px-4 py-2 text-xs text-muted">
        <Info className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
        <span><span className="font-medium text-fg">What to do here: </span>{HELP[s.step]}</span>
      </p>
    </nav>
  );
}
