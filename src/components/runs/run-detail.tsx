"use client";

import { ArrowLeft, CircleCheck, FileSpreadsheet, SearchX } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty";
import { Stat } from "@/components/ui/stat";
import { useMeta } from "@/components/shell/use-meta";
import { getRun, type RollbackResult } from "@/lib/api-client";
import type { RunRecord } from "@/lib/types";
import { ErrorTable } from "./error-table";
import { JournalSummary } from "./journal-summary";
import { RollbackButton } from "./rollback-dialog";
import { StatusBadge, absoluteTime, duration, entityLabel } from "./run-format";

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 truncate text-[13px]">{children}</dd>
    </div>
  );
}

function RollbackNotice({ result }: { result: RollbackResult }) {
  const parts = [
    typeof result.deleted === "number" && `${result.deleted.toLocaleString()} rows deleted`,
    typeof result.restored === "number" && `${result.restored.toLocaleString()} rows restored`,
  ].filter(Boolean);
  return (
    <div role="status" className="flex items-center gap-2 rounded-lg border border-success/25 bg-success/10 px-4 py-3 text-[13px] text-success">
      <CircleCheck className="size-4 shrink-0" />
      Rolled back{parts.length ? `: ${parts.join(", ")}.` : "."} The database is back to how it was before this run.
    </div>
  );
}

export function RunDetail({ id }: { id: string }) {
  const { meta } = useMeta();
  const [run, setRun] = useState<RunRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rollback, setRollback] = useState<RollbackResult | null>(null);

  const load = useCallback(async () => {
    try {
      setRun(await getRun(id));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const back = (
    <Link href="/runs" className={buttonClass("ghost", "sm", "-ml-2.5 mb-4")}>
      <ArrowLeft /> Run history
    </Link>
  );

  if (error)
    return (
      <>
        {back}
        <Card>
          <EmptyState
            icon={<SearchX />}
            title="Could not load this run"
            description={error}
            action={<Button onClick={() => void load()}>Try again</Button>}
          />
        </Card>
      </>
    );

  if (!run)
    return (
      <div aria-busy className="space-y-4">
        {back}
        <div className="h-8 w-64 animate-pulse rounded bg-surface-2" />
        <div className="h-24 animate-pulse rounded-lg bg-surface-2" />
        <div className="h-64 animate-pulse rounded-lg bg-surface-2" />
      </div>
    );

  const company = meta?.companies.find((c) => c.id === run.companyId)?.name ?? `#${run.companyId}`;
  const errors = run.errors.filter((e) => e.status === "error");

  return (
    <div className="space-y-6">
      <div>
        {back}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight">{entityLabel(run.entity)} import</h1>
              <StatusBadge status={run.status} />
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-[13px] text-muted">
              <FileSpreadsheet className="size-3.5" aria-hidden />
              {run.fileName}
            </p>
          </div>
          <RollbackButton
            run={run}
            onDone={(r) => {
              setRollback(r);
              if (r.run) setRun(r.run);
              else void load();
            }}
          />
        </div>
      </div>

      {rollback && <RollbackNotice result={rollback} />}

      <Card className="grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Created" value={run.counts.created.toLocaleString()} tone={run.counts.created ? "success" : "neutral"} />
        <Stat label="Updated" value={run.counts.updated.toLocaleString()} tone={run.counts.updated ? "info" : "neutral"} />
        <Stat label="Skipped" value={run.counts.skipped.toLocaleString()} />
        <Stat label="Errors" value={run.counts.error.toLocaleString()} tone={run.counts.error ? "danger" : "neutral"} />
        <dl className="col-span-full grid gap-x-6 gap-y-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <Meta label="Company">{company}</Meta>
          <Meta label="Duplicates">{run.strategy === "skip" ? "Skip existing" : run.strategy === "update" ? "Update existing" : "Always create"}</Meta>
          <Meta label="Started">{absoluteTime(run.startedAt)}</Meta>
          <Meta label="Duration">{duration(run) ?? "In progress"}</Meta>
          <Meta label="Run ID">
            <span className="font-mono text-xs">{run.id}</span>
          </Meta>
        </dl>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <ErrorTable errors={errors} fileName={run.fileName} />
        <JournalSummary journal={run.journal} />
      </div>
    </div>
  );
}
