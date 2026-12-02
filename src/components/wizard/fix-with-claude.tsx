"use client";

import clsx from "clsx";
import { Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import type { FieldDef } from "@/lib/types";
import { aiFix } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";
import { useImport, type Cell } from "@/store/import-store";
import { AI_OFF_HINT, useAiEnabled } from "@/components/shell/use-meta";
import { coerce, show } from "./grid-cell";
import { fmt, type ErrorIndex } from "./derive";

const BATCH = 50;
const MAX_BATCHES = 10;

interface Proposal {
  row: number;
  field: string;
  from: Cell;
  to: Cell;
  reason: string;
  accept: boolean;
}

export function FixWithClaude({ fields, candidates, idx }: { fields: FieldDef[]; candidates: number[]; idx: ErrorIndex }) {
  const { toast } = useToast();
  const editCells = useImport((s) => s.editCells);
  const ai = useAiEnabled();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [total, setTotal] = useState(0);
  const [props, setProps] = useState<Proposal[]>([]);
  const cancelled = useRef(false);

  const rowsToFix = candidates.filter((i) => idx.errorRows.has(i)).slice(0, BATCH * MAX_BATCHES);
  const byKey = new Map(fields.map((f) => [f.key, f]));

  async function run() {
    setOpen(true);
    setBusy(true);
    setProps([]);
    cancelled.current = false;
    const { rows, entity } = useImport.getState();
    const batches = Math.ceil(rowsToFix.length / BATCH);
    setTotal(batches);
    setDone(0);
    for (let b = 0; b < batches && !cancelled.current; b++) {
      const slice = rowsToFix.slice(b * BATCH, (b + 1) * BATCH);
      const allowed = new Set(slice);
      try {
        const res = await aiFix(entity, slice.map((i) => ({ index: i, data: rows[i].data, errors: [...(idx.byRow.get(i)?.values() ?? [])] })));
        const next: Proposal[] = [];
        for (const fx of res.fixes) {
          const f = byKey.get(fx.field);
          if (!f || !allowed.has(fx.index)) continue;
          const to = typeof fx.value === "string" ? coerce(f, fx.value) : fx.value;
          const from = rows[fx.index].data[f.key] ?? null;
          if (to !== from) next.push({ row: fx.index, field: f.key, from, to, reason: fx.reason, accept: true });
        }
        setProps((p) => [...p, ...next]);
      } catch (e) {
        toast({ title: "Claude could not propose fixes", description: (e as Error).message, tone: "warning" });
        break;
      }
      setDone(b + 1);
    }
    setBusy(false);
  }

  function apply() {
    const chosen = props.filter((p) => p.accept);
    editCells(chosen.map((p) => ({ row: p.row, field: p.field, value: p.to })));
    toast({ title: `Applied ${fmt(chosen.length)} fix(es)`, description: "Rows were re-validated. Revert any cell from the formula bar.", tone: "success" });
    setOpen(false);
  }

  const accepted = props.filter((p) => p.accept).length;
  const setAll = (accept: boolean) => setProps((p) => p.map((x) => ({ ...x, accept })));

  return (
    <>
      <Button size="sm" icon={<Sparkles />} onClick={run} disabled={!ai || !rowsToFix.length} title={!ai ? AI_OFF_HINT : rowsToFix.length ? `Send ${rowsToFix.length} erroring rows to Claude for proposed fixes. Nothing changes until you apply.` : "No erroring rows in scope"}>
        {ai ? "Fix with Claude" : "Fix with Claude (off)"}
      </Button>
      <Dialog
        open={open}
        onClose={() => {
          cancelled.current = true;
          setOpen(false);
        }}
        title="Fixes proposed by Claude"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAll(false)} disabled={!props.length}>Reject all</Button>
            <Button variant="ghost" onClick={() => setAll(true)} disabled={!props.length}>Accept all</Button>
            <Button variant="primary" onClick={apply} disabled={busy || !accepted}>Apply {fmt(accepted)} fix(es)</Button>
          </>
        }
      >
        {busy && (
          <div className="mb-3 space-y-1.5">
            <Progress value={done} max={total} label="Claude progress" />
            <p className="text-xs text-muted">Batch {Math.min(done + 1, total)} of {total}, {fmt(rowsToFix.length)} rows. Nothing changes until you apply.</p>
          </div>
        )}
        {!busy && !props.length && <p className="text-muted">Claude did not propose any changes. These rows likely need source data you have to supply.</p>}
        <ul className="-mx-4 max-h-[50vh] divide-y divide-line overflow-auto border-y border-line">
          {props.map((p, i) => (
            <li key={`${p.row}:${p.field}`} className={clsx("flex items-start gap-3 px-4 py-2", !p.accept && "opacity-50")}>
              <input
                type="checkbox"
                checked={p.accept}
                aria-label={`Accept fix for row ${p.row + 2}`}
                onChange={(e) => setProps((xs) => xs.map((x, j) => (j === i ? { ...x, accept: e.target.checked } : x)))}
                className="mt-0.5 accent-[rgb(var(--accent))]"
              />
              <div className="min-w-0 flex-1 text-xs">
                <p className="text-muted tnum">Row {p.row + 2}, {byKey.get(p.field)?.label}</p>
                <p className="mt-0.5 font-mono">
                  <del className="bg-danger/10 text-danger">{show(p.from) || "empty"}</del>{" "}
                  <ins className="bg-success/10 text-success no-underline">{show(p.to) || "empty"}</ins>
                </p>
                <p className="mt-0.5 text-muted">{p.reason}</p>
              </div>
            </li>
          ))}
        </ul>
        {candidates.filter((i) => idx.errorRows.has(i)).length > rowsToFix.length && (
          <p className="mt-3 text-xs text-muted">Only the first {fmt(rowsToFix.length)} erroring rows were sent. Apply these and run again for the rest.</p>
        )}
      </Dialog>
    </>
  );
}
