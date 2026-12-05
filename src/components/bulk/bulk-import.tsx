"use client";

import { Download, FileSpreadsheet, FlaskConical, Rocket, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useCompany } from "@/components/shell/company-store";
import { useMeta } from "@/components/shell/use-meta";
import { BulkChat } from "./bulk-chat";
import { BulkPlan } from "./bulk-plan";
import { issuesOf, useBulk } from "./bulk-store";

export function BulkImport({ dbTarget }: { dbTarget: ReactNode }) {
  const { companyId } = useCompany();
  const { steps, runs, busy, run, clear, runCompany } = useBulk();
  const { meta } = useMeta();
  const nameOf = (id: number | null) => meta?.companies.find((c) => c.id === id)?.name ?? `#${id}`;
  const otherCompany = runCompany !== null && runCompany !== companyId && Object.keys(runs).length > 0;
  const [confirm, setConfirm] = useState(false);
  // Coming back from the wizard's "Fix": pull its saved edits into the plan.
  useEffect(() => useBulk.getState().syncFixes(), []);
  const active = steps.filter((s) => s.entity);
  const total = active.reduce((n, s) => n + s.rows.length, 0);
  const bad = active.reduce((n, s) => n + issuesOf(s).badRows, 0);
  const phases = active.map((s) => runs[s.id]?.phase);
  // Approve only after a clean dry run of the current plan (plan edits reset runs, so a stale preview can't be approved).
  const reviewed = !busy && !otherCompany && phases.includes("checked") && phases.every((p) => p === "checked" || p === "waiting");
  const sum = (k: "created" | "skipped" | "error") => active.reduce((n, s) => n + (runs[s.id]?.counts?.[k] ?? 0), 0);
  const waiting = active.filter((s) => runs[s.id]?.phase === "waiting");
  const blocked = companyId === null ? "Pick a target company in the top bar" : !active.length ? "Nothing to import yet" : null;

  return (
    <div className="space-y-4">
      <TemplateBar company={companyId === null ? null : nameOf(companyId)} />
      <BulkChat />
      {steps.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {dbTarget}
            <Badge>{active.length} tabs · {total.toLocaleString()} rows</Badge>
            {bad > 0 && <Badge tone="warning">{bad} rows will be skipped as errors unless fixed</Badge>}
            {blocked && <Badge tone="danger">{blocked}</Badge>}
            {otherCompany && <Badge tone="danger">Results below are for {nameOf(runCompany)}, not {nameOf(companyId)}. Run the dry run again.</Badge>}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" icon={<Trash2 />} disabled={busy} onClick={clear}>Clear</Button>
            <Button size="sm" icon={<FlaskConical />} loading={busy} disabled={!!blocked} onClick={() => companyId && run("dry", companyId)}>
              Dry run
            </Button>
            <Button variant="primary" size="sm" icon={<Rocket />} disabled={!!blocked || !reviewed} title={reviewed ? undefined : "Run the dry run first and review the results"} onClick={() => setConfirm(true)}>
              Approve &amp; migrate
            </Button>
          </div>
        </div>
      )}
      <BulkPlan />
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Approve and migrate into the database?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => { setConfirm(false); if (companyId && companyId === runCompany) void run("commit", companyId); }}>Import {total.toLocaleString()} rows</Button>
          </>
        }
      >
        <div className="space-y-2">
          <div>{dbTarget}</div>
          <p>Target company: <b>{nameOf(companyId)}</b> (#{companyId}). The dry run was checked against this same company. Tabs run in order: {active.map((s) => s.tab).join(" → ")}.</p>
          <p>Records already in AutoWorx are matched and skipped, never duplicated. Rows with errors are skipped and listed so you can fix and re-upload them. Each tab becomes a run you can roll back from Run history.</p>
          <p>
            Dry run result: <b>{sum("created").toLocaleString()}</b> would be added, <b>{sum("skipped").toLocaleString()}</b> already exist (skipped),{" "}
            <b className={sum("error") ? "text-danger" : undefined}>{sum("error").toLocaleString()}</b> with errors (skipped).
          </p>
          {waiting.length > 0 && <p className="text-warning">Not previewed because they depend on earlier tabs: {waiting.map((s) => s.tab).join(", ")}. They are checked row by row during the import.</p>}
        </div>
      </Dialog>
    </div>
  );
}

/** The standard workbook (public/templates, built by scripts/make-template.py). One copy per company, named after it. */
function TemplateBar({ company }: { company: string | null }) {
  const file = `AWX migration${company ? ` - ${company.replace(/[\\/:*?"<>|]/g, "")}` : ""}.xlsx`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-4 py-3">
      <div className="flex items-center gap-3 text-[13px]">
        <FileSpreadsheet className="size-5 shrink-0 text-accent" aria-hidden />
        <div>
          <div className="font-medium">Standard migration template</div>
          <div className="text-xs text-muted">
            One workbook per company: a tab per record type, headers that map automatically, dropdowns and instructions. Fill it, then drop it below.
            {company ? <> This copy is for <b className="text-fg">{company}</b>.</> : " Pick the company in the top bar first."}
          </div>
        </div>
      </div>
      <div className="flex gap-2">
        <a className={buttonClass("ghost", "sm")} href="/templates/migration-template-example.xlsx" download="AWX migration - example.xlsx">
          Example
        </a>
        <a className={buttonClass("primary", "sm")} href="/templates/migration-template.xlsx" download={file}>
          <Download aria-hidden />
          Download template
        </a>
      </div>
    </div>
  );
}
