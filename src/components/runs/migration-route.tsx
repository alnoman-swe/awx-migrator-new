"use client";

import clsx from "clsx";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { groupByTier, orderEntities, type OrderedEntity } from "@/components/shell/order";
import type { RunSummary } from "@/lib/api-client";
import { ENTITY_META } from "@/lib/entities/meta";
import { StatusBadge, entityLabel, relativeTime } from "./run-format";

const ordered = orderEntities(ENTITY_META);
const tiers = groupByTier(ordered);

function EntityStep({ e, last, next }: { e: OrderedEntity; last?: RunSummary; next: boolean }) {
  return (
    <Link
      href={`/import/${e.key}`}
      className={clsx(
        "group relative block rounded-lg border bg-surface p-3 transition-colors hover:border-line-strong focus-ring",
        next ? "border-accent ring-1 ring-accent/40" : "border-line",
      )}
    >
      {next && (
        <span className="absolute -top-2 right-3 rounded-full bg-accent px-2 text-[10px] font-semibold leading-4 text-accent-fg">
          Next up
        </span>
      )}
      <div className="flex items-center gap-2">
        <span
          className={clsx(
            "grid size-5 shrink-0 place-items-center rounded-full font-mono text-[10px] tnum",
            last?.status === "completed" ? "bg-accent text-accent-fg" : "border border-line-strong text-muted",
          )}
        >
          {e.step}
        </span>
        <span className="truncate text-[13px] font-medium">{e.label}</span>
        <ArrowUpRight className="ml-auto size-3.5 text-faint transition-colors group-hover:text-fg" aria-hidden />
      </div>
      <p className="mt-1.5 line-clamp-2 min-h-8 text-xs leading-4 text-muted">{e.description}</p>
      <div className="mt-2.5 flex items-center justify-between gap-2 text-xs">
        <span className="truncate text-faint">
          {e.dependsOn.length ? `After ${e.dependsOn.map(entityLabel).join(", ")}` : "No prerequisites"}
        </span>
        {last ? (
          <span className="flex shrink-0 items-center gap-1.5" title={`Last run ${relativeTime(last.startedAt)}`}>
            <StatusBadge status={last.status} />
          </span>
        ) : (
          <span className="shrink-0 text-faint">Not run</span>
        )}
      </div>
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
    <>
    {runs && (
      <div className="mb-5 flex flex-wrap items-center gap-4 rounded-lg border border-line bg-surface p-4">
        <div className="min-w-56 flex-1 space-y-1.5">
          <p className="text-[13px] font-medium tnum">
            {done === ordered.length ? "All entities imported" : `${done} of ${ordered.length} entities imported`}
            {companyId === null && <span className="font-normal text-faint"> (pick a company to see its progress)</span>}
          </p>
          <Progress value={done} max={ordered.length} label="Migration progress" />
        </div>
        {next && (
          <Link href={`/import/${next.key}`} className={buttonClass("primary")}>
            {done ? "Continue" : "Start"}: {next.label}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </div>
    )}
    <ol className="grid gap-x-3 gap-y-5 sm:grid-cols-2 xl:grid-flow-col xl:auto-cols-fr xl:grid-cols-none">
      {tiers.map((group, t) => (
        <li key={t} className="min-w-0">
          <div className="mb-2 flex items-center gap-2 text-xs text-muted">
            <span className="font-medium text-fg">Phase {t + 1}</span>
            <span className="h-px flex-1 bg-line" aria-hidden />
          </div>
          <ul className="space-y-2">
            {group.map((e) => (
              <li key={e.key}>
                <EntityStep e={e} last={lastFor(e.key)} next={e.key === nextKey} />
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
    </>
  );
}
