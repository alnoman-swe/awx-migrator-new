"use client";

import { useContext, useState, type ReactNode } from "react";
import type { DuplicateStrategy, ErrorPolicy } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DbTargetContext, fmt } from "./derive";

const STRATEGY: Record<DuplicateStrategy, string> = {
  skip: "Keep existing",
  update: "Update existing",
  create: "Add anyway",
};
const POLICY: Record<ErrorPolicy, string> = {
  "skip-bad-rows": "Skip and continue",
  stop: "Stop",
};

export function CommitConfirm({
  open,
  onClose,
  onConfirm,
  entity,
  entityLabel,
  company,
  rows,
  dropped,
  strategy,
  policy,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  entity: string;
  entityLabel: string;
  company: string;
  rows: number;
  dropped: number;
  strategy: DuplicateStrategy;
  policy: ErrorPolicy;
}) {
  const { node: db, local } = useContext(DbTargetContext);
  const [typed, setTyped] = useState("");
  // Typing the entity name guards real databases; the local test DB only needs the click.
  const ok = local || typed.trim().toLowerCase() === entity;

  const items: [string, ReactNode][] = [
    ["Company", <strong key="c" className="text-fg">{company}</strong>],
    ["Database", db ?? <span key="d" className="text-faint">see top bar</span>],
    ["Entity", entityLabel],
    ["Rows", <span key="r" className="tnum">{fmt(rows)}{dropped > 0 && <span className="text-warning"> ({fmt(dropped)} skipped)</span>}</span>],
    ["Existing records", STRATEGY[strategy]],
    ["If a row fails", POLICY[policy]],
  ];

  return (
    <Dialog
      open={open}
      onClose={() => {
        setTyped("");
        onClose();
      }}
      title={`Import ${fmt(rows)} ${entityLabel.toLowerCase()}?`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={!ok} onClick={() => { setTyped(""); onConfirm(); }}>
            Import {fmt(rows)} rows
          </Button>
        </>
      }
    >
      <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-2 rounded-md border border-line bg-surface-2/50 p-3 text-[13px]">
        {items.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="min-w-0">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs leading-5 text-muted">
        You can undo this import later from History.
      </p>
      {!local && <label className="mt-3 block space-y-1">
        <span className="text-xs">
          Type <code className="rounded bg-surface-2 px-1 font-mono">{entity}</code> to confirm
        </span>
        <Input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ok && onConfirm()} aria-label="Confirmation" />
      </label>}
    </Dialog>
  );
}
