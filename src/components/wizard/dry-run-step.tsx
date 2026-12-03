"use client";

import { FlaskConical, RefreshCw } from "lucide-react";
import { useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Stat } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { useCompany } from "@/components/shell/company-store";
import type { DryRunBody } from "@/lib/api-client";
import { isStale, useImport } from "@/store/import-store";
import { fmt, nRows, useErrorIndex, useMeta } from "./derive";
import { ResultsTable } from "./results-table";
import { StepFooter } from "./step-footer";
import { StrategyPicker } from "./strategy-picker";
import { useStream } from "./use-stream";

export function DryRunStep() {
  const meta = useMeta();
  const { toast } = useToast();
  const { companyId } = useCompany();
  const s = useImport();
  const idx = useErrorIndex();
  const { state, start, cancel } = useStream("/api/dry-run");
  const stale = isStale(s) || (!!s.dryRun && s.dryRun.companyId !== companyId);
  const rows = useMemo(() => {
    const ex = new Set(s.excluded);
    return s.rows.filter((r) => !ex.has(r.index));
  }, [s.rows, s.excluded]);

  async function run() {
    if (companyId === null) return;
    const version = useImport.getState().version;
    const body: DryRunBody = { entity: s.entity, companyId, strategy: s.strategy, rows };
    const res = await start(body, rows.length);
    if (res.fatal) {
      toast({ title: "Dry run failed", description: res.fatal, tone: "danger" });
      return;
    }
    if (res.cancelled) return;
    s.patch({ dryRun: { results: res.results, counts: res.counts, version, companyId } });
    toast({
      title: res.counts.error ? `Dry run found ${nRows(res.counts.error)} with problems` : "Dry run passed",
      description: "The database was not changed.",
      tone: res.counts.error ? "warning" : "success",
    });
  }

  // A dry run writes nothing, so start it as soon as it is missing or out of date (entering the step, changing strategy).
  const needsRun = companyId !== null && rows.length > 0 && (!s.dryRun || stale);
  useEffect(() => {
    if (needsRun) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsRun, s.version, companyId]);

  const result = state.running ? null : s.dryRun;
  const blocked =
    companyId === null ? "Pick a target company in the top bar" : !s.dryRun ? "Run a dry run first" : stale ? "Data or settings changed since the dry run. Run it again." : null;

  return (
    <>
      <div className="mx-auto w-full max-w-[1100px] flex-1 space-y-4 p-4">
        <Card>
          <CardHeader
            title="Dry run"
            description="Runs the real import inside a transaction, then rolls it back. Nothing is saved."
            actions={
              state.running ? (
                <Button size="sm" variant="ghost" onClick={cancel}>Cancel</Button>
              ) : (
                <Button variant="primary" icon={s.dryRun ? <RefreshCw /> : <FlaskConical />} disabled={companyId === null || !rows.length} onClick={run}>
                  {s.dryRun ? "Run dry run again" : `Dry run ${fmt(rows.length)} rows`}
                </Button>
              )
            }
          />
          <CardBody className="space-y-4">
            <StrategyPicker
              value={s.strategy}
              onChange={(strategy) => s.patch({ strategy, version: s.version + 1 })}
              matchHint={meta.matchHint}
              disabled={state.running}
            />
            {idx.errorRows.size > 0 && (
              <p className="rounded-md bg-warning/10 px-3 py-2 text-xs text-warning">
                {nRows(idx.errorRows.size)} {idx.errorRows.size === 1 ? "fails" : "fail"} validation and will be reported as errors. Fix them in Review, or exclude them.
              </p>
            )}
            {state.running && (
              <div className="space-y-1.5">
                <Progress value={state.done} max={state.total || rows.length} label="Dry run progress" />
                <p className="text-xs text-muted tnum">
                  Checked {fmt(state.done)} of {fmt(state.total || rows.length)} rows, {fmt(state.counts.error)} problems so far
                </p>
              </div>
            )}
          </CardBody>
        </Card>

        {result && (
          <Card>
            <CardHeader
              title={stale ? "Last dry run (out of date)" : "Dry run result"}
              description={stale ? "You changed data or the duplicate strategy since this ran." : result.counts.error ? "Fix the rows below, then run again." : "Every row can be imported."}
            />
            <CardBody className="grid grid-cols-2 gap-4 border-b border-line sm:grid-cols-4">
              <Stat label="Would create" value={fmt(result.counts.created)} tone="success" />
              <Stat label="Would update" value={fmt(result.counts.updated)} tone="info" />
              <Stat label="Would skip" value={fmt(result.counts.skipped)} />
              <Stat label="Errors" value={fmt(result.counts.error)} tone={result.counts.error ? "danger" : "neutral"} />
            </CardBody>
            <ResultsTable
              results={result.results}
              fields={meta.fields}
              onEdit={(r) => {
                s.setFocus({ row: r.index, field: r.field });
                s.setStep(2);
              }}
            />
          </Card>
        )}
      </div>
      <StepFooter onBack={() => s.setStep(2)} onNext={() => s.setStep(4)} nextLabel="Continue to commit" blocked={blocked} />
    </>
  );
}
