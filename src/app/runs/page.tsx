import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { RunsList } from "@/components/runs/runs-list";

export const metadata: Metadata = { title: "Run history" };

export default function RunsPage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-8">
      <PageHeader
        title="History"
        description="Every import, newest first. Open one to see details or undo it."
      />
      <RunsList />
    </div>
  );
}
