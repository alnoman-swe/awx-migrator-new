"use client";

import clsx from "clsx";
import { CheckCircle2 } from "lucide-react";
import { useMemo } from "react";
import type { CellError, FieldDef } from "@/lib/types";

export function ErrorSummary({
  fields,
  errors,
  active,
  onPick,
}: {
  fields: FieldDef[];
  errors: CellError[];
  active: string | null;
  onPick: (field: string | null) => void;
}) {
  const groups = useMemo(() => {
    const m = new Map<string, { error: number; warning: number; messages: Map<string, number> }>();
    for (const e of errors) {
      const g = m.get(e.field) ?? { error: 0, warning: 0, messages: new Map() };
      g[e.severity]++;
      g.messages.set(e.message, (g.messages.get(e.message) ?? 0) + 1);
      m.set(e.field, g);
    }
    return [...m.entries()].sort((a, b) => b[1].error - a[1].error || b[1].warning - a[1].warning);
  }, [errors]);

  const label = (k: string) => fields.find((f) => f.key === k)?.label ?? k;

  if (!groups.length) {
    return (
      <div className="flex items-center gap-2 p-4 text-xs text-success">
        <CheckCircle2 className="size-4" /> Every row passes validation.
      </div>
    );
  }

  return (
    <ul className="divide-y divide-line">
      {groups.map(([field, g]) => (
        <li key={field}>
          <button
            type="button"
            onClick={() => onPick(active === field ? null : field)}
            aria-pressed={active === field}
            className={clsx("w-full px-3 py-2.5 text-left hover:bg-surface-2 focus-ring", active === field && "bg-accent/10")}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="truncate text-[13px] font-medium">{label(field)}</span>
              <span className="flex shrink-0 gap-1.5 text-[11px] tnum">
                {g.error > 0 && <span className="text-danger">{g.error.toLocaleString()} err</span>}
                {g.warning > 0 && <span className="text-warning">{g.warning.toLocaleString()} warn</span>}
              </span>
            </span>
            <span className="mt-1 block space-y-0.5">
              {[...g.messages.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([msg, n]) => (
                <span key={msg} className="block truncate text-[11px] text-muted" title={msg}>
                  {n > 1 && <span className="tnum text-faint">{n.toLocaleString()}x </span>}
                  {msg}
                </span>
              ))}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
