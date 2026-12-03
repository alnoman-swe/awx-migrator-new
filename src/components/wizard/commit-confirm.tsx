"use client";

import { useContext, useState, type ReactNode } from "react";
import type { DuplicateStrategy, ErrorPolicy } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { DbTargetContext, fmt } from "./derive";

const STRATEGY: Record<DuplicateStrategy, string> = {
  skip: "Skip existing records",
  update: "Update existing records",
  create: "Always create new records",
};
const POLICY: Record<ErrorPolicy, string> = {
  "skip-bad-rows": "Skip bad rows and continue",
  stop: "Stop at the first error",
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
    ["Rows to write", <span key="r" className="font-mono tnum">{fmt(rows)}{dropped > 0 && <span className="text-warning"> ({fmt(dropped)} with errors left out)</span>}</span>],
    ["Duplicates", STRATEGY[strategy]],
    ["On error", POLICY[policy]],
  ];

  return (
    <Dialog
      open={open}
      onClose={() => {
        setTyped("");
        onClose();
      }}
      title={`Write ${fmt(rows)} ${entityLabel.toLowerCase()} to the database?`}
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
        Each batch commits on its own. Every created or changed record is journaled, so the whole run can be rolled back from its run page.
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
