"use client";

import Link from "next/link";
import { Card, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { useCompany } from "@/components/shell/company-store";
import { MigrationRoute } from "./migration-route";
import { RunsTable } from "./runs-table";
import { useRuns } from "./use-runs";

export function Dashboard() {
  const { runs, error, loading } = useRuns();
  const { companyId } = useCompany();

  return (
    <div className="space-y-8">
      <MigrationRoute runs={runs} companyId={companyId} />

      <Card>
        <CardHeader
          title="Recent runs"
          actions={
            <Link href="/runs" className={buttonClass("ghost", "sm")}>
              View all
            </Link>
          }
        />
        {error ? (
          <p role="alert" className="px-4 py-6 text-[13px] text-danger">
            Could not load runs: {error}
          </p>
        ) : (
          <RunsTable runs={runs?.slice(0, 5) ?? null} loading={loading} />
        )}
      </Card>
    </div>
  );
}
