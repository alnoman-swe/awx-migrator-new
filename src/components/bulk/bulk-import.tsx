"use client";

import { Download, FileSpreadsheet, FlaskConical, Rocket, Trash2 } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClass } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useCompany } from "@/components/shell/company-store";
import { useMeta } from "@/components/shell/use-meta";
import { BulkDrop } from "./bulk-drop";
import { BulkPlan } from "./bulk-plan";
import { issuesOf, useBulk } from "./bulk-store";

export function BulkImport({ dbTarget }: { dbTarget: ReactNode }) {
  const { companyId } = useCompany();
  const { steps, runs, busy, run, clear, runCompany } = useBulk();
  const { meta } = useMeta();
  const nameOf = (id: number | null) => meta?.companies.find((c) => c.id === id)?.name ?? `#${id}`;
  const otherCompany = runCompany !== null && runCompany !== companyId && Object.keys(runs).length > 0;
  const [confirm, setConfirm] = useState(false);
  const [ready, setReady] = useState(() => useBulk.persist.hasHydrated());
  useEffect(() => {
    // Restore the saved session once per page load (not on in-app navigation, where a run may still be live),
    // then pull in edits saved by the wizard's "Fix".
    const restore = useBulk.persist.hasHydrated() ? Promise.resolve() : useBulk.persist.rehydrate();
    void Promise.resolve(restore).finally(() => {
      useBulk.getState().syncFixes();
      setReady(true);
    });
  }, []);
  // Leaving mid-run stops the remaining tabs, so ask first.
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  const active = steps.filter((s) => s.entity);
  const total = active.reduce((n, s) => n + s.rows.length, 0);
  const bad = active.reduce((n, s) => n + issuesOf(s).badRows, 0);
  const phases = active.map((s) => runs[s.id]?.phase);
  // Approve only after a clean dry run of the current plan (plan edits reset runs, so a stale preview can't be approved).
  const reviewed = !busy && !otherCompany && phases.includes("checked") && phases.every((p) => p === "checked" || p === "waiting");
  const sum = (k: "created" | "skipped" | "error") => active.reduce((n, s) => n + (runs[s.id]?.counts?.[k] ?? 0), 0);
  const waiting = active.filter((s) => runs[s.id]?.phase === "waiting");
  const blocked = companyId === null ? "Pick a company at the top" : !active.length ? "Nothing to import yet" : null;

  if (!ready) return <div className="h-40" aria-busy />;
  return (
    <div className="space-y-5">
      {!steps.length && <TemplateBar company={companyId === null ? null : nameOf(companyId)} />}
      <BulkDrop />
      {steps.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <span className="text-[13px] font-medium text-fg">{active.length} tabs · {total.toLocaleString()} rows</span>
            {bad > 0 && <Badge tone="warning">{bad} rows have errors (will be skipped)</Badge>}
            {blocked && <Badge tone="danger">{blocked}</Badge>}
            {otherCompany && <Badge tone="danger">Tested for {nameOf(runCompany)}, not {nameOf(companyId)}. Test again.</Badge>}
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" icon={<Trash2 />} disabled={busy} onClick={clear}>Clear</Button>
            <Button icon={<FlaskConical />} loading={busy} disabled={!!blocked} onClick={() => companyId && run("dry", companyId)}>
              1. Test run
            </Button>
            <Button variant="primary" icon={<Rocket />} disabled={!!blocked || !reviewed} title={reviewed ? undefined : "Do a test run first"} onClick={() => setConfirm(true)}>
              2. Import
            </Button>
          </div>
        </div>
      )}
      <BulkPlan />
      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`Import ${total.toLocaleString()} rows?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button variant="primary" onClick={() => { setConfirm(false); if (companyId && companyId === runCompany) void run("commit", companyId); }}>Import {total.toLocaleString()} rows</Button>
          </>
        }
      >
        <div className="space-y-3">
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-2 rounded-lg border border-line bg-surface-2/50 p-3 text-[13px]">
            <dt className="text-muted">Company</dt><dd><b>{nameOf(companyId)}</b> (#{companyId})</dd>
            <dt className="text-muted">Database</dt><dd className="min-w-0">{dbTarget}</dd>
            <dt className="text-muted">New</dt><dd className="tnum">{sum("created").toLocaleString()}</dd>
            <dt className="text-muted">Already exist</dt><dd className="tnum">{sum("skipped").toLocaleString()} <span className="text-faint">(kept, not duplicated)</span></dd>
            <dt className="text-muted">With errors</dt><dd className={sum("error") ? "tnum text-danger" : "tnum"}>{sum("error").toLocaleString()} <span className="text-faint">(skipped)</span></dd>
          </dl>
          {waiting.length > 0 && <p className="text-xs text-warning">{waiting.map((s) => s.tab).join(", ")} couldn&apos;t be tested ahead (they depend on earlier tabs) and will be checked during the import.</p>}
          <p className="text-xs text-muted">You can undo each tab later from History.</p>
        </div>
      </Dialog>
    </div>
  );
}

/** The standard workbook (public/templates, built by scripts/make-template.py). One copy per company, named after it. */
function TemplateBar({ company }: { company: string | null }) {
  const file = `AWX migration${company ? ` - ${company.replace(/[\\/:*?"<>|]/g, "")}` : ""}.xlsx`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent/20 bg-accent/5 px-5 py-4">
      <div className="flex items-center gap-3 text-[13px]">
        <FileSpreadsheet className="size-6 shrink-0 text-accent" aria-hidden />
        <div>
          <div className="font-medium">New shop? Start with our template</div>
          <div className="text-xs text-muted">Fill in one tab per data type, then drop the file below.</div>
        </div>
      </div>
      <div className="flex gap-2">
        <a className={buttonClass("ghost")} href="/templates/migration-template-example.xlsx" download="AWX migration - example.xlsx">
          See example
        </a>
        <a className={buttonClass("primary")} href="/templates/migration-template.xlsx" download={file}>
          <Download aria-hidden />
          Download template
        </a>
      </div>
    </div>
  );
}
