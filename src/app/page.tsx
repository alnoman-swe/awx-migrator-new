import { PageHeader } from "@/components/shell/page-header";
import { Dashboard } from "@/components/runs/dashboard";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Migrate shop data"
        description="Start with the card marked Next up. For each entity: upload the file, map its columns, fix flagged rows, dry run, then commit. New here? Read the Guide in the sidebar."
      />
      <Dashboard />
    </div>
  );
}
