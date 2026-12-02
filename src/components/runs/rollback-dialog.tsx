"use client";

import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { rollbackRun, type RollbackResult } from "@/lib/api-client";
import type { RunRecord } from "@/lib/types";

export function RollbackButton({
  run,
  onDone,
}: {
  run: RunRecord;
  onDone: (result: RollbackResult) => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const writes = run.journal.length;
  const disabled = run.status === "rolled-back" || run.status === "running" || writes === 0;

  const reset = () => {
    setOpen(false);
    setTyped("");
    setError(null);
  };
  const close = () => {
    if (!busy) reset();
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await rollbackRun(run.id);
      toast({ title: "Run rolled back", description: `${writes.toLocaleString()} writes reverted.`, tone: "success" });
      setBusy(false);
      reset();
      onDone(result);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      toast({ title: "Rollback failed", description: message, tone: "danger" });
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        variant="danger"
        icon={<RotateCcw />}
        disabled={disabled}
        onClick={() => setOpen(true)}
        title={disabled ? (run.status === "rolled-back" ? "Already rolled back" : "Nothing to roll back") : undefined}
      >
        Roll back
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title="Roll back this run?"
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} disabled={typed !== run.entity} onClick={() => void confirm()}>
              Roll back {writes.toLocaleString()} writes
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (typed === run.entity && !busy) void confirm();
          }}
          className="space-y-3"
        >
          <p className="text-muted">
            This deletes every row the run created and restores every row it updated, in one transaction. Records
            other runs created on top of these (for example vehicles for these clients) can block it.
          </p>
          <label className="block space-y-1.5">
            <span className="text-xs text-muted">
              Type <code className="rounded bg-surface-2 px-1 font-mono text-fg">{run.entity}</code> to confirm
            </span>
            <Input autoFocus autoComplete="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
          </label>
          {error && (
            <p role="alert" className="rounded-md border border-danger/25 bg-danger/10 px-3 py-2 text-xs text-danger">
              {error}
            </p>
          )}
        </form>
      </Dialog>
    </>
  );
}
