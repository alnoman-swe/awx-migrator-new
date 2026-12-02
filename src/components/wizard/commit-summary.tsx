"use client";

import { ArrowRight, CheckCircle2, CircleAlert, History } from "lucide-react";
import Link from "next/link";
import type { EntityKey } from "@/lib/types";
import { buttonClass } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Stat } from "@/components/ui/stat";
import { ENTITY_META } from "@/lib/entities/meta";
import { orderEntities } from "@/components/shell/order";
import type { Counts } from "@/store/import-store";
import { fmt } from "./derive";

export function CommitSummary({
  entity,
  runId,
  counts,
  cancelled,
  fatal,
}: {
  entity: EntityKey;
  runId?: string;
  counts: Counts;
  cancelled?: boolean;
  fatal?: string;
}) {
  const order = orderEntities(ENTITY_META);
  const next = order[order.findIndex((e) => e.key === entity) + 1];
  const ok = !cancelled && !fatal;

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            {ok ? <CheckCircle2 className="size-4 text-success" /> : <CircleAlert className="size-4 text-warning" />}
            {fatal ? "Import stopped" : cancelled ? "Import cancelled" : "Import finished"}
          </span>
        }
        description={
          fatal ??
          (cancelled
            ? "Batches that finished before you cancelled are saved. Open the run history to review or roll them back."
            : "Every write is journaled. If something looks wrong, roll the run back from its run page.")
        }
      />
      <CardBody className="grid grid-cols-2 gap-4 border-b border-line sm:grid-cols-4">
        <Stat label="Created" value={fmt(counts.created)} tone="success" />
        <Stat label="Updated" value={fmt(counts.updated)} tone="info" />
        <Stat label="Skipped" value={fmt(counts.skipped)} />
        <Stat label="Errors" value={fmt(counts.error)} tone={counts.error ? "danger" : "neutral"} />
      </CardBody>
      <CardBody className="flex flex-wrap items-center gap-2">
        <Link href={runId ? `/runs/${runId}` : "/runs"} className={buttonClass("secondary", "md")}>
          <History /> {runId ? "Open run and rollback" : "Run history"}
        </Link>
        {next && (
          <Link href={`/import/${next.key}`} className={buttonClass("primary", "md")}>
            Import {next.label.toLowerCase()} next <ArrowRight />
          </Link>
        )}
      </CardBody>
    </Card>
  );
}
