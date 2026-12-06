"use client";

import clsx from "clsx";
import { ArrowRight, Check, Layers } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { orderEntities, type OrderedEntity } from "@/components/shell/order";
import type { RunSummary } from "@/lib/api-client";
import { ENTITY_META } from "@/lib/entities/meta";
import { StatusBadge, entityLabel } from "./run-format";

const ordered = orderEntities(ENTITY_META);

function EntityCard({ e, last, next }: { e: OrderedEntity; last?: RunSummary; next: boolean }) {
  const done = last?.status === "completed";
  return (
    <Link
      href={`/import/${e.key}`}
      className={clsx(
        "group flex items-center gap-3 rounded-xl border bg-surface p-3.5 transition-all hover:-translate-y-px hover:shadow-md focus-ring",
        next ? "border-accent ring-2 ring-accent/15" : "border-line hover:border-line-strong",
      )}
    >
      <span
        className={clsx(
          "grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold tnum",
          done ? "bg-success/10 text-success" : next ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted",
        )}
      >
        {done ? <Check className="size-4" strokeWidth={3} aria-label="imported" /> : e.step}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{e.label}</span>
        <span className="block truncate text-xs text-faint">
          {e.dependsOn.length ? `After ${e.dependsOn.map(entityLabel).join(", ")}` : "Start anytime"}
        </span>
      </span>
      {last && !done ? <StatusBadge status={last.status} /> : null}
      <ArrowRight className="size-4 shrink-0 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-fg" aria-hidden />
    </Link>
  );
}

export function MigrationRoute({ runs, companyId }: { runs: RunSummary[] | null; companyId: number | null }) {
  const lastFor = (key: string) =>
    runs?.find((r) => r.entity === key && (companyId === null || r.companyId === companyId));
  const nextKey = runs ? ordered.find((e) => lastFor(e.key)?.status !== "completed")?.key : undefined;
  const done = ordered.filter((e) => lastFor(e.key)?.status === "completed").length;
  const next = ordered.find((e) => e.key === nextKey);

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center gap-6 rounded-2xl border border-line bg-surface p-6 shadow-sm">
        <div className="min-w-64 flex-1 space-y-3">
          <div>
            <p className="text-xs font-medium text-muted">Progress</p>
            <p className="text-lg font-semibold tnum">
              {done === ordered.length ? "All done 🎉" : `${done} of ${ordered.length} imported`}
            </p>
          </div>
          <Progress value={done} max={ordered.length} tone={done === ordered.length ? "success" : "info"} label="Migration progress" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/bulk" className={buttonClass("secondary")}>
            <Layers aria-hidden /> Import a whole workbook
          </Link>
          {next && (
            <Link href={`/import/${next.key}`} className={buttonClass("primary")}>
              {done ? "Continue" : "Start"} with {next.label} <ArrowRight aria-hidden />
            </Link>
          )}
        </div>
      </section>

      <section aria-labelledby="route-h">
        <h2 id="route-h" className="mb-3 text-sm font-semibold">
          Import order <span className="font-normal text-faint">· go top to bottom</span>
        </h2>
        <ol className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {ordered.map((e) => (
            <li key={e.key}>
              <EntityCard e={e} last={lastFor(e.key)} next={e.key === nextKey} />
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
