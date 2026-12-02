"use client";

import clsx from "clsx";
import { memo, useEffect, useRef, useState } from "react";
import type { CellError, FieldDef } from "@/lib/types";
import { parseBool, parseNumber } from "@/lib/transform";
import type { Cell } from "@/store/import-store";

export function coerce(f: FieldDef, text: string): Cell {
  const v = text.trim();
  if (!v) return null;
  if (f.type === "int" || f.type === "decimal") return parseNumber(v) ?? v;
  if (f.type === "boolean") return parseBool(v) ?? v;
  return v;
}

export const show = (v: Cell) => (v === null || v === undefined ? "" : String(v));

export const GridCell = memo(function GridCell({
  value,
  error,
  edited,
  active,
  editing,
  width,
  field,
  initial,
  onCommit,
  onCancel,
  onPointer,
}: {
  value: Cell;
  error?: CellError;
  edited: boolean;
  active: boolean;
  editing: boolean;
  width: number;
  field: FieldDef;
  initial?: string;
  onCommit: (value: Cell, move: "down" | "right" | "left" | null) => void;
  onCancel: () => void;
  onPointer: (edit: boolean) => void;
}) {
  const text = show(value);
  return (
    <div
      role="gridcell"
      aria-selected={active}
      aria-invalid={error?.severity === "error" || undefined}
      title={error ? `${error.severity === "error" ? "Error" : "Warning"}: ${error.message}` : text.length > 24 ? text : undefined}
      onMouseDown={() => onPointer(false)}
      onDoubleClick={() => onPointer(true)}
      style={{ width }}
      className={clsx(
        "relative flex h-full shrink-0 items-center border-r border-line px-2 text-xs tnum",
        error?.severity === "error" && "bg-danger/10 text-danger",
        error?.severity === "warning" && "bg-warning/10",
        active && "z-[1] outline outline-2 -outline-offset-2 outline-accent",
        (field.type === "int" || field.type === "decimal") && "justify-end",
      )}
    >
      {editing ? (
        <Editor initial={initial ?? text} field={field} onCommit={onCommit} onCancel={onCancel} />
      ) : (
        <span className={clsx("truncate", !text && "text-faint")}>{text || (error ? "missing" : "")}</span>
      )}
      {edited && !editing && (
        <span aria-label="Edited" className="absolute right-0 top-0 size-0 border-l-[6px] border-t-[6px] border-l-transparent border-t-accent" />
      )}
    </div>
  );
});

function Editor({
  initial,
  field,
  onCommit,
  onCancel,
}: {
  initial: string;
  field: FieldDef;
  onCommit: (value: Cell, move: "down" | "right" | "left" | null) => void;
  onCancel: () => void;
}) {
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const latest = useRef(v);
  latest.current = v;

  const commit = (move: "down" | "right" | "left" | null) => {
    if (done.current) return;
    done.current = true;
    onCommit(coerce(field, latest.current), move);
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;

  useEffect(() => {
    const el = ref.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
    return () => {
      if (el && !el.isConnected) commitRef.current(null);
    };
  }, []);

  return (
    <>
      <input
        ref={ref}
        value={v}
        list={field.enumValues ? `enum-${field.key}` : undefined}
        aria-label={`Edit ${field.label}`}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => commit(null)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            e.preventDefault();
            commit("down");
          } else if (e.key === "Tab") {
            e.preventDefault();
            commit(e.shiftKey ? "left" : "right");
          } else if (e.key === "Escape") {
            done.current = true;
            onCancel();
          }
        }}
        className="absolute inset-0 z-[2] w-full bg-surface px-2 text-xs text-fg outline outline-2 -outline-offset-2 outline-accent"
      />
      {field.enumValues && (
        <datalist id={`enum-${field.key}`}>
          {field.enumValues.map((e) => <option key={e} value={e} />)}
        </datalist>
      )}
    </>
  );
}
