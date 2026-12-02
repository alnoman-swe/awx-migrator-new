"use client";

import clsx from "clsx";
import type { DuplicateStrategy } from "@/lib/types";

const OPTIONS: { value: DuplicateStrategy; title: string; body: string }[] = [
  { value: "skip", title: "Skip existing", body: "Matching records stay untouched and are linked for later imports. Safest choice." },
  { value: "update", title: "Update existing", body: "Fills mapped, non-empty fields on the matching record. Old values are saved for rollback." },
  { value: "create", title: "Always create", body: "Inserts every row as a new record, even when a match exists. Can create duplicates." },
];

export function StrategyPicker({
  value,
  onChange,
  matchHint,
  disabled,
}: {
  value: DuplicateStrategy;
  onChange: (v: DuplicateStrategy) => void;
  matchHint: string;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="space-y-2">
      <legend className="mb-2 text-xs text-muted">When a row matches an existing record ({matchHint})</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {OPTIONS.map((o) => (
          <label
            key={o.value}
            className={clsx(
              "cursor-pointer rounded-md border p-3 transition-colors focus-within:ring-2 focus-within:ring-accent/60",
              value === o.value ? "border-accent bg-accent/5" : "border-line hover:border-line-strong",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <input type="radio" name="strategy" value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            <span className="flex items-center gap-2 text-[13px] font-medium">
              <span className={clsx("size-3 rounded-full border-2", value === o.value ? "border-accent bg-accent" : "border-line-strong")} />
              {o.title}
            </span>
            <span className="mt-1 block text-xs leading-5 text-muted">{o.body}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
