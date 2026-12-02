"use client";

import clsx from "clsx";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FieldDef } from "@/lib/types";
import { useImport, type Cell } from "@/store/import-store";
import type { ErrorIndex } from "./derive";
import { GridCell } from "./grid-cell";

export interface Active {
  pos: number;
  col: number;
}

const ROW_H = 32;
const LEAD = 36 + 64;
const widthOf = (f: FieldDef) =>
  f.type === "text" ? 240 : f.type === "boolean" ? 90 : f.type === "int" || f.type === "decimal" ? 120 : f.type === "date" ? 120 : 170;

export function ReviewGrid({
  fields,
  visible,
  idx,
  excluded,
  selected,
  onSelect,
  active,
  setActive,
  fieldFilter,
  onFieldFilter,
}: {
  fields: FieldDef[];
  visible: number[];
  idx: ErrorIndex;
  excluded: Set<number>;
  selected: Set<number>;
  onSelect: (rows: number[], on: boolean) => void;
  active: Active | null;
  setActive: (a: Active | null) => void;
  fieldFilter: string | null;
  onFieldFilter: (f: string | null) => void;
}) {
  const rows = useImport((s) => s.rows);
  const edits = useImport((s) => s.edits);
  const editCells = useImport((s) => s.editCells);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [editing, setEditing] = useState<{ initial?: string } | null>(null);
  const widths = useMemo(() => fields.map(widthOf), [fields]);
  const lefts = useMemo(() => widths.reduce<number[]>((a, w, i) => [...a, i ? a[i - 1] + widths[i - 1] : 0], []), [widths]);
  const total = LEAD + widths.reduce((a, b) => a + b, 0);

  const v = useVirtualizer({ count: visible.length, getScrollElement: () => scrollRef.current, estimateSize: () => ROW_H, overscan: 15 });

  useEffect(() => {
    if (!active) return;
    v.scrollToIndex(active.pos, { align: "auto" });
    const el = scrollRef.current;
    if (!el) return;
    const left = LEAD + lefts[active.col];
    const right = left + widths[active.col];
    if (left - LEAD < el.scrollLeft) el.scrollLeft = left - LEAD;
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth;
  }, [active, v, lefts, widths]);

  function move(a: Active, dPos: number, dCol: number) {
    const pos = Math.max(0, Math.min(visible.length - 1, a.pos + dPos));
    const col = Math.max(0, Math.min(fields.length - 1, a.col + dCol));
    setActive({ pos, col });
  }

  function commit(a: Active, value: Cell, dir: "down" | "right" | "left" | null) {
    const row = visible[a.pos];
    const field = fields[a.col].key;
    if (row !== undefined && value !== (rows[row]?.data[field] ?? null)) editCells([{ row, field, value }]);
    setEditing(null);
    if (dir === "down") move(a, 1, 0);
    else if (dir === "right") move(a, 0, 1);
    else if (dir === "left") move(a, 0, -1);
    scrollRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!active || editing) return;
    const k = e.key;
    const nav: Record<string, [number, number]> = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1], PageDown: [20, 0], PageUp: [-20, 0] };
    if (nav[k]) move(active, ...nav[k]);
    else if (k === "Tab") move(active, 0, e.shiftKey ? -1 : 1);
    else if (k === "Enter" || k === "F2") setEditing({});
    else if (k === "Delete" || k === "Backspace") commit(active, null, null);
    else if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) setEditing({ initial: k });
    else return;
    e.preventDefault();
  }

  const allSelected = visible.length > 0 && visible.every((i) => selected.has(i));

  return (
    <div
      ref={scrollRef}
      tabIndex={0}
      role="grid"
      aria-rowcount={visible.length}
      aria-colcount={fields.length}
      onKeyDown={onKeyDown}
      className="relative min-h-0 flex-1 overflow-auto rounded-lg border border-line bg-surface focus-ring"
    >
      <div style={{ width: total, height: v.getTotalSize() + ROW_H }} className="relative">
        <div role="row" className="sticky top-0 z-[3] flex border-b border-line bg-surface-2 text-xs font-medium text-muted" style={{ height: ROW_H }}>
          <div className="sticky left-0 z-[1] flex w-[100px] shrink-0 items-center gap-3 border-r border-line bg-surface-2 px-2.5">
            <input type="checkbox" aria-label="Select all shown rows" checked={allSelected} onChange={(e) => onSelect(visible, e.target.checked)} className="accent-[rgb(var(--accent))]" />
            Row
          </div>
          {fields.map((f, i) => {
            const c = idx.byField.get(f.key);
            return (
              <button
                key={f.key}
                type="button"
                role="columnheader"
                style={{ width: widths[i] }}
                title={`${f.description}${c ? `\nClick to show only rows with ${f.label} issues` : ""}`}
                onClick={() => c && onFieldFilter(fieldFilter === f.key ? null : f.key)}
                className={clsx("flex shrink-0 items-center gap-1.5 border-r border-line px-2 text-left", fieldFilter === f.key && "bg-accent/10 text-accent")}
              >
                <span className="truncate">{f.label}{f.required && <span className="text-danger">*</span>}</span>
                {c?.error ? <span className="rounded bg-danger/15 px-1 text-[10px] text-danger tnum">{c.error.toLocaleString()}</span> : null}
                {c?.warning ? <span className="rounded bg-warning/15 px-1 text-[10px] text-warning tnum">{c.warning.toLocaleString()}</span> : null}
              </button>
            );
          })}
        </div>

        {v.getVirtualItems().map((vr) => {
          const rowIdx = visible[vr.index];
          const row = rows[rowIdx];
          if (!row) return null;
          const errs = idx.byRow.get(rowIdx);
          const isEx = excluded.has(rowIdx);
          const isActiveRow = active?.pos === vr.index;
          return (
            <div
              key={rowIdx}
              role="row"
              aria-rowindex={vr.index + 1}
              className={clsx("absolute left-0 flex border-b border-line", isEx && "opacity-40 line-through decoration-faint", isActiveRow && "bg-accent/5")}
              style={{ top: ROW_H + vr.start, height: ROW_H, width: total }}
            >
              <div className={clsx("sticky left-0 z-[2] flex w-[100px] shrink-0 items-center gap-3 border-r border-line px-2.5 text-xs text-muted tnum", isActiveRow ? "bg-surface-2" : "bg-surface")}>
                <input type="checkbox" aria-label={`Select row ${rowIdx + 2}`} checked={selected.has(rowIdx)} onChange={(e) => onSelect([rowIdx], e.target.checked)} className="accent-[rgb(var(--accent))]" />
                <span className={clsx(errs && [...errs.values()].some((x) => x.severity === "error") && "font-medium text-danger")}>{rowIdx + 2}</span>
              </div>
              {fields.map((f, c) => {
                const isActive = isActiveRow && active?.col === c;
                return (
                  <GridCell
                    key={f.key}
                    field={f}
                    width={widths[c]}
                    value={row.data[f.key] ?? null}
                    error={errs?.get(f.key)}
                    edited={edits[rowIdx]?.[f.key] !== undefined}
                    active={isActive}
                    editing={isActive && !!editing}
                    initial={isActive ? editing?.initial : undefined}
                    onPointer={(edit) => {
                      setActive({ pos: vr.index, col: c });
                      setEditing(edit ? {} : null);
                    }}
                    onCommit={(val, dir) => commit({ pos: vr.index, col: c }, val, dir)}
                    onCancel={() => {
                      setEditing(null);
                      scrollRef.current?.focus();
                    }}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
