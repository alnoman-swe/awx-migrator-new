"use client";

import { createContext, useMemo, type ReactNode } from "react";
import type { CellError, ColumnMapping, FieldDef } from "@/lib/types";
import { entityMeta, isStale, useImport, type ImportState } from "@/store/import-store";

export function isMapped(m: ColumnMapping | undefined) {
  if (!m) return false;
  const hasConst = (m.constant ?? "") !== "";
  if (m.transform === "constant") return hasConst;
  if (m.transform === "concat") return !!m.sources?.length || hasConst;
  return !!m.source || hasConst;
}

export function unmappedRequired(fields: FieldDef[], mappings: ColumnMapping[]) {
  return fields.filter((f) => f.required && !isMapped(mappings.find((m) => m.field === f.key)));
}

export interface ErrorIndex {
  byRow: Map<number, Map<string, CellError>>;
  byField: Map<string, { error: number; warning: number }>;
  errorRows: Set<number>;
  warningRows: Set<number>;
  errorCount: number;
  warningCount: number;
}

export function indexErrors(errors: CellError[]): ErrorIndex {
  const byRow = new Map<number, Map<string, CellError>>();
  const byField = new Map<string, { error: number; warning: number }>();
  const errorRows = new Set<number>();
  const warningRows = new Set<number>();
  let errorCount = 0;
  let warningCount = 0;
  for (const e of errors) {
    let r = byRow.get(e.row);
    if (!r) byRow.set(e.row, (r = new Map()));
    const prev = r.get(e.field);
    if (!prev || (prev.severity === "warning" && e.severity === "error")) r.set(e.field, e);
    const f = byField.get(e.field) ?? { error: 0, warning: 0 };
    f[e.severity]++;
    byField.set(e.field, f);
    if (e.severity === "error") {
      errorRows.add(e.row);
      errorCount++;
    } else {
      warningRows.add(e.row);
      warningCount++;
    }
  }
  return { byRow, byField, errorRows, warningRows, errorCount, warningCount };
}

export function useErrorIndex() {
  const errors = useImport((s) => s.errors);
  return useMemo(() => indexErrors(errors), [errors]);
}

export function useMeta() {
  const entity = useImport((s) => s.entity);
  return useMemo(() => entityMeta(entity), [entity]);
}

export function reachable(s: ImportState): number {
  if (!s.raw.length) return 0;
  if (unmappedRequired(entityMeta(s.entity).fields, s.mappings).length) return 1;
  if (!s.dryRun || isStale(s)) return 3;
  return 4;
}

export const fmt = (n: number) => n.toLocaleString();
export const nRows = (n: number) => `${fmt(n)} ${n === 1 ? "row" : "rows"}`;

export const DbTargetContext = createContext<{ node: ReactNode; local: boolean }>({ node: null, local: false });
