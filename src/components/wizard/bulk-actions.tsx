"use client";

import { Replace } from "lucide-react";
import { useState } from "react";
import type { FieldDef } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Input, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useImport, type Cell } from "@/store/import-store";
import { coerce, show } from "./grid-cell";
import { fmt } from "./derive";

type Mode = "replace" | "set";

export function BulkActions({ fields, target, targetLabel }: { fields: FieldDef[]; target: number[]; targetLabel: string }) {
  const { toast } = useToast();
  const editCells = useImport((s) => s.editCells);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("replace");
  const [field, setField] = useState(fields[0]?.key ?? "");
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [whole, setWhole] = useState(false);
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [value, setValue] = useState("");

  const f = fields.find((x) => x.key === field);

  function apply() {
    if (!f) return;
    const rows = useImport.getState().rows;
    const changes: { row: number; field: string; value: Cell }[] = [];
    for (const i of target) {
      const cur = rows[i]?.data[f.key] ?? null;
      const text = show(cur);
      let next: Cell | undefined;
      if (mode === "set") {
        if (onlyEmpty && text !== "") continue;
        next = coerce(f, value);
      } else if (whole ? text === find : find !== "" && text.includes(find)) {
        next = coerce(f, whole ? replace : text.split(find).join(replace));
      }
      if (next !== undefined && next !== cur) changes.push({ row: i, field: f.key, value: next });
    }
    editCells(changes);
    toast({
      title: changes.length ? `Updated ${fmt(changes.length)} cell(s) in ${f.label}` : "No cells matched",
      description: changes.length ? "Each change can be reverted from the cell." : undefined,
      tone: changes.length ? "success" : "neutral",
    });
    if (changes.length) setOpen(false);
  }

  return (
    <>
      <Button size="sm" icon={<Replace />} onClick={() => setOpen(true)} disabled={!target.length}>
        Bulk edit
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`Bulk edit ${targetLabel}`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="primary" onClick={apply} disabled={mode === "replace" && !find && !whole}>
              {mode === "replace" ? "Replace" : "Set value"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="inline-flex rounded-md border border-line p-0.5" role="tablist">
            {(["replace", "set"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => setMode(m)}
                className={`rounded px-2.5 py-1 text-xs font-medium focus-ring ${mode === m ? "bg-surface-2 text-fg" : "text-muted"}`}
              >
                {m === "replace" ? "Find and replace" : "Set column value"}
              </button>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-muted">Column</span>
            <Select value={field} onChange={setField} options={fields.map((x) => ({ value: x.key, label: x.label }))} />
          </label>
          {mode === "replace" ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-xs text-muted">Find</span>
                  <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder={whole ? "empty cell" : ""} />
                </label>
                <label className="space-y-1">
                  <span className="text-xs text-muted">Replace with</span>
                  <Input value={replace} onChange={(e) => setReplace(e.target.value)} />
                </label>
              </div>
              <Checkbox checked={whole} onChange={setWhole} label="Match the whole cell (leave Find blank to fill empty cells)" />
            </>
          ) : (
            <>
              <label className="block space-y-1">
                <span className="text-xs text-muted">New value {f?.enumValues && `(one of ${f.enumValues.join(", ")})`}</span>
                <Input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Leave blank to clear" />
              </label>
              <Checkbox checked={onlyEmpty} onChange={setOnlyEmpty} label="Only fill cells that are empty" />
            </>
          )}
          <p className="text-xs text-muted">Applies to {fmt(target.length)} {targetLabel}. Excluded rows are included if they are in scope.</p>
        </div>
      </Dialog>
    </>
  );
}
