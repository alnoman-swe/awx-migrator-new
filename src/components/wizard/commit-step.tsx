"use client";

import clsx from "clsx";
import { DatabaseZap } from "lucide-react";
import { useMemo, useState } from "react";
import type { ErrorPolicy } from "@/lib/types";
import type { CommitBody } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Stat } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { useCompany } from "@/components/shell/company-store";
import { useMeta as useShellMeta } from "@/components/shell/use-meta";
import { isStale, useImport } from "@/store/import-store";
import { fmt, useErrorIndex, useMeta } from "./derive";
import { CommitConfirm } from "./commit-confirm";
import { CommitSummary } from "./commit-summary";
import { ResultsTable } from "./results-table";
import { StepFooter } from "./step-footer";
import { useStream } from "./use-stream";

const POLICIES: { value: ErrorPolicy; title: string; body: string }[] = [
  { value: "skip-bad-rows", title: "Skip bad rows", body: "Rows that fail are left out and listed; the rest are imported." },
  { value: "stop", title: "Stop on first error", body: "The run halts at the first failing row. Earlier batches stay saved." },
];

export function CommitStep() {
  const meta = useMeta();
  const { toast } = useToast();
  const { companyId } = useCompany();
  const { meta: shell } = useShellMeta();
  const s = useImport();
  const idx = useErrorIndex();
  const { state, start, cancel } = useStream("/api/commit");
  const [confirm, setConfirm] = useState(false);
  const company = shell?.companies.find((c) => c.id === companyId);

  const { rows, dropped } = useMemo(() => {
    const ex = new Set(s.excluded);
    const kept = s.rows.filter((r) => !ex.has(r.index));
    if (s.policy !== "skip-bad-rows") return { rows: kept, dropped: 0 };
    const good = kept.filter((r) => !idx.errorRows.has(r.index));
    return { rows: good, dropped: kept.length - good.length };
  }, [s.rows, s.excluded, s.policy, idx]);

  const stale = isStale(s) || s.dryRun?.companyId !== companyId;
  const blocked =
    companyId === null ? "Pick a target company in the top bar"
    : stale ? "Run the dry run again before committing"
    : s.policy === "stop" && idx.errorRows.size ? `${fmt(idx.errorRows.size)} rows fail validation. Fix them or choose Skip bad rows.`
    : !rows.length ? "No rows to import"
    : null;

  async function run() {
    setConfirm(false);
    if (blocked || companyId === null) return;
    const body: CommitBody = { entity: s.entity, companyId, strategy: s.strategy, policy: s.policy, fileName: s.fileName ?? "upload", rows };
    const res = await start(body, rows.length);
    if (res.finished || res.runId || res.results.length) s.patch({ commit: { runId: res.runId, counts: res.counts } });
    if (res.fatal) toast({ title: "Import stopped", description: res.fatal, tone: "danger" });
    else if (res.cancelled) toast({ title: "Import cancelled", description: "Finished batches stay saved and can be rolled back.", tone: "warning" });
    else toast({ title: "Import finished", description: `${fmt(res.counts.created)} created, ${fmt(res.counts.updated)} updated.`, tone: "success" });
  }

  const finished = !state.running && (state.finished || state.fatal || state.cancelled);
  const live = state.running || finished;

  return (
    <>
      <div className="mx-auto w-full max-w-[1100px] flex-1 space-y-4 p-4">
        {finished || (s.commit && !live) ? (
          <CommitSummary entity={s.entity} runId={state.runId ?? s.commit?.runId} counts={live ? state.counts : s.commit!.counts} cancelled={state.cancelled} fatal={state.fatal} />
        ) : (
          <Card>
            <CardHeader title="Commit to the database" description="This is the only step that writes data." />
            <CardBody className="space-y-4">
              <fieldset disabled={state.running} className="grid gap-2 sm:grid-cols-2">
                <legend className="mb-2 text-xs text-muted">If a row fails</legend>
                {POLICIES.map((p) => (
                  <label key={p.value} className={clsx("cursor-pointer rounded-md border p-3 focus-within:ring-2 focus-within:ring-accent/60", s.policy === p.value ? "border-accent bg-accent/5" : "border-line hover:border-line-strong")}>
                    <input type="radio" name="policy" className="sr-only" checked={s.policy === p.value} onChange={() => s.patch({ policy: p.value })} />
                    <span className="text-[13px] font-medium">{p.title}</span>
                    <span className="mt-1 block text-xs leading-5 text-muted">{p.body}</span>
                  </label>
                ))}
              </fieldset>
              <div className="grid grid-cols-2 gap-4 rounded-md border border-line p-3 sm:grid-cols-4">
                <Stat label="Rows to write" value={fmt(rows.length)} />
                <Stat label="Left out (validation)" value={fmt(dropped)} tone={dropped ? "warning" : "neutral"} />
                <Stat label="Excluded by you" value={fmt(s.excluded.length)} />
                <Stat label="Dry-run errors" value={fmt(s.dryRun?.counts.error ?? 0)} tone={s.dryRun?.counts.error ? "danger" : "neutral"} />
              </div>
              {state.running ? (
                <div className="space-y-2">
                  <Progress value={state.done} max={state.total || rows.length} label="Import progress" />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted tnum">
                    <span>
                      {fmt(state.done)} of {fmt(state.total || rows.length)} rows: {fmt(state.counts.created)} created, {fmt(state.counts.updated)} updated, {fmt(state.counts.skipped)} skipped, <span className={state.counts.error ? "text-danger" : ""}>{fmt(state.counts.error)} errors</span>
                    </span>
                    <Button size="sm" variant="ghost" onClick={cancel}>Cancel after this batch</Button>
                  </div>
                </div>
              ) : (
                <Button variant="primary" icon={<DatabaseZap />} disabled={!!blocked} onClick={() => setConfirm(true)}>
                  Import {fmt(rows.length)} rows
                </Button>
              )}
            </CardBody>
          </Card>
        )}
        {state.results.some((r) => r.status === "error") && (
          <Card>
            <ResultsTable results={state.results} fields={meta.fields} />
          </Card>
        )}
      </div>
      <StepFooter onBack={state.running || s.commit ? undefined : () => s.setStep(3)} blocked={s.commit || state.running ? null : blocked} />
      <CommitConfirm
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={run}
        entity={s.entity}
        entityLabel={meta.label}
        company={company ? `${company.name} (#${company.id})` : `Company #${companyId ?? "?"}`}
        rows={rows.length}
        dropped={dropped}
        strategy={s.strategy}
        policy={s.policy}
      />
    </>
  );
}
