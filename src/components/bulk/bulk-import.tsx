"use client";

import { FlaskConical, Rocket, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useCompany } from "@/components/shell/company-store";
import { BulkChat } from "./bulk-chat";
import { BulkPlan } from "./bulk-plan";
import { issuesOf, useBulk } from "./bulk-store";

export function BulkImport({ dbTarget }: { dbTarget: ReactNode }) {
  const { companyId } = useCompany();
  const { steps, runs, busy, run, clear } = useBulk();
  const [confirm, setConfirm] = useState(false);
  const active = steps.filter((s) => s.entity);
  const total = active.reduce((n, s) => n + s.rows.length, 0);
  const bad = active.reduce((n, s) => n + issuesOf(s).badRows, 0);
  const checked = active.some((s) => runs[s.id]?.phase === "checked");
  const blocked = companyId === null ? "Pick a target company in the top bar" : !active.length ? "Nothing to import yet" : null;

  return (
    <div className="space-y-4">
      <BulkChat />
      {steps.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {dbTarget}
            <Badge>{active.length} tabs · {total.toLocaleString()} rows</Badge>
            {bad > 0 && <Badge tone="warning">{bad} rows will be skipped as errors unless fixed</Badge>}
            {blocked && <Badge tone="danger">{blocked}</Badge>}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" icon={<Trash2 />} disabled={busy} onClick={clear}>Clear</Button>
            <Button size="sm" icon={<FlaskConical />} loading={busy} disabled={!!blocked} onClick={() => companyId && run("dry", companyId)}>
              Dry run
            </Button>
            <Button variant="primary" size="sm" icon={<Rocket />} disabled={!!blocked || busy} onClick={() => setConfirm(true)}>
              Import all in order
            </Button>
          </div>
        </div>
      )}
      <BulkPlan />
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Import everything into the database?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => { setConfirm(false); if (companyId) void run("commit", companyId); }}>Import {total.toLocaleString()} rows</Button>
          </>
        }
      >
        <div className="space-y-2">
          <div>{dbTarget}</div>
          <p>Company #{companyId}. Tabs run in order: {active.map((s) => s.tab).join(" → ")}.</p>
          <p>Records already in AutoWorx are matched and skipped, never duplicated. Rows with errors are skipped and listed so you can fix and re-upload them. Each tab becomes a run you can roll back from Run history.</p>
          {!checked && <p className="text-warning">You have not run a dry run yet.</p>}
        </div>
      </Dialog>
    </div>
  );
}
