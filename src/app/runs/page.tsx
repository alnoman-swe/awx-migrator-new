import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { RunsList } from "@/components/runs/runs-list";

export const metadata: Metadata = { title: "Run history" };

export default function RunsPage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader
        title="Run history"
        description="Every committed import, newest first. Open a run to see its row errors, what it wrote, and to roll it back."
      />
      <RunsList />
    </div>
  );
}
