"use client";

import clsx from "clsx";
import { PencilLine } from "lucide-react";
import { useState } from "react";
import type { FieldDef, RowResult } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { fmt } from "./derive";

type Status = RowResult["status"];
const LIMIT = 500;

export function ResultsTable({
  results,
  fields,
  onEdit,
}: {
  results: RowResult[];
  fields: FieldDef[];
  onEdit?: (r: RowResult) => void;
}) {
  const counts = results.reduce<Record<Status, number>>((a, r) => ({ ...a, [r.status]: a[r.status] + 1 }), { error: 0, created: 0, updated: 0, skipped: 0 });
  const [status, setStatus] = useState<Status>(counts.error ? "error" : "created");
  const shown = results.filter((r) => r.status === status);
  const label = (k?: string) => fields.find((f) => f.key === k)?.label ?? k ?? "";

  return (
    <div>
      <div className="flex gap-1 border-b border-line px-3 pt-2" role="tablist">
        {(["error", "created", "updated", "skipped"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={status === s}
            onClick={() => setStatus(s)}
            className={clsx("-mb-px border-b-2 px-2.5 pb-2 text-xs font-medium capitalize focus-ring", status === s ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg")}
          >
            {s === "error" ? "Errors" : s} <span className={clsx("tnum", s === "error" && counts.error ? "text-danger" : "text-faint")}>{fmt(counts[s])}</span>
          </button>
        ))}
      </div>
      {!shown.length ? (
        <p className="px-4 py-6 text-center text-xs text-muted">No {status === "error" ? "errors" : `${status} rows`}.</p>
      ) : (
        <div className="max-h-[420px] overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-surface-2 text-left text-muted">
              <tr>
                <th className="w-16 px-3 py-1.5 font-medium">Row</th>
                <th className="w-40 px-3 py-1.5 font-medium">Field</th>
                <th className="px-3 py-1.5 font-medium">{status === "error" ? "Problem" : "Record"}</th>
                {onEdit && status === "error" && <th className="w-20" />}
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, LIMIT).map((r) => (
                <tr key={r.index} className="border-t border-line">
                  <td className="px-3 py-1.5 tnum text-muted">{r.index + 2}</td>
                  <td className="px-3 py-1.5">{label(r.field)}</td>
                  <td className={clsx("px-3 py-1.5", r.status === "error" && "text-danger")}>
                    {r.message ?? (r.id !== undefined ? `#${r.id}` : "")}
                  </td>
                  {onEdit && status === "error" && (
                    <td className="px-2 py-1 text-right">
                      <Button size="sm" variant="ghost" icon={<PencilLine />} onClick={() => onEdit(r)}>Fix</Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {shown.length > LIMIT && <p className="px-3 py-2 text-xs text-muted">Showing the first {LIMIT} of {fmt(shown.length)}. The review grid lists them all under Dry-run errors.</p>}
        </div>
      )}
    </div>
  );
}
