"use client";

import { Eye, FileStack, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { useCompany } from "@/components/shell/company-store";
import { MigrationRoute } from "./migration-route";
import { RunsTable } from "./runs-table";
import { useRuns } from "./use-runs";

const tips = [
  {
    icon: <Eye />,
    title: "Dry run before you commit",
    body: "A dry run writes every row inside a transaction and rolls it back, so you see real database errors without changing anything.",
  },
  {
    icon: <RotateCcw />,
    title: "Every commit can be rolled back",
    body: "Runs record each row they create or update. Roll back from the run page; later dependent imports must be rolled back first.",
  },
  {
    icon: <FileStack />,
    title: "Save mappings as templates",
    body: "Exports from the same shop system share headers. Save the mapping once and reuse it for the next file.",
  },
  {
    icon: <Sparkles />,
    title: "AI suggestions are reviewed, not applied",
    body: "Claude can suggest column mappings (Map step) and propose fixes for red cells (Review step). Nothing changes until you accept it.",
  },
];

export function Dashboard() {
  const { runs, error, loading } = useRuns();
  const { companyId } = useCompany();

  return (
    <div className="space-y-8">
      <section aria-labelledby="route-h">
        <div className="mb-3 flex items-baseline justify-between gap-4">
          <h2 id="route-h" className="text-sm font-semibold">
            Migration order
          </h2>
          <p className="text-xs text-muted">Later phases look up records from earlier ones.</p>
        </div>
        <MigrationRoute runs={runs} companyId={companyId} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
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
            <RunsTable runs={runs?.slice(0, 6) ?? null} loading={loading} />
          )}
        </Card>
        <Card>
          <CardHeader
            title="Working safely"
            actions={
              <Link href="/guide" className={buttonClass("ghost", "sm")}>
                Full guide
              </Link>
            }
          />
          <CardBody className="space-y-4">
            {tips.map((t) => (
              <div key={t.title} className="flex gap-3">
                <span className="mt-0.5 text-accent [&_svg]:size-4">{t.icon}</span>
                <div>
                  <p className="text-[13px] font-medium">{t.title}</p>
                  <p className="mt-0.5 text-xs leading-5 text-muted">{t.body}</p>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
