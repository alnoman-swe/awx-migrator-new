"use client";

import clsx from "clsx";
import { Database, Undo2 } from "lucide-react";
import type { CellError, FieldDef, RowResult } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { useImport } from "@/store/import-store";
import { show } from "./grid-cell";

export function FormulaBar({
  row,
  field,
  error,
  dbError,
}: {
  row: number | undefined;
  field: FieldDef | undefined;
  error?: CellError;
  dbError?: RowResult;
}) {
  const value = useImport((s) => (row !== undefined && field ? s.rows[row]?.data[field.key] ?? null : null));
  const original = useImport((s) => (row !== undefined && field ? s.base[row]?.data[field.key] ?? null : null));
  const edited = useImport((s) => (row !== undefined && field ? s.edits[row]?.[field.key] !== undefined : false));
  const revertCell = useImport((s) => s.revertCell);

  if (row === undefined || !field) {
    return (
      <div className="flex h-9 items-center rounded-md border border-line bg-surface px-3 text-xs text-faint">
        Select a cell. Type or press Enter to edit, Tab to move right, Delete to clear.
      </div>
    );
  }

  return (
    <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-line bg-surface px-3 py-1.5 text-xs">
      <span className="shrink-0 font-medium tnum text-muted">
        Row {row + 2}, {field.label}
      </span>
      <span className="min-w-0 flex-1 truncate font-mono text-fg" title={show(value)}>
        {show(value) || <span className="text-faint">empty</span>}
      </span>
      {error && (
        <span className={clsx("shrink-0", error.severity === "error" ? "text-danger" : "text-warning")}>{error.message}</span>
      )}
      {dbError && (!dbError.field || dbError.field === field.key) && (
        <span className="flex shrink-0 items-center gap-1 text-danger">
          <Database className="size-3.5" /> Test run: {dbError.message}
        </span>
      )}
      {edited && (
        <Button size="sm" variant="ghost" icon={<Undo2 />} onClick={() => revertCell(row, field.key)} title={`Original: ${show(original) || "empty"}`}>
          Revert to {show(original) ? `"${show(original).slice(0, 24)}"` : "empty"}
        </Button>
      )}
    </div>
  );
}
