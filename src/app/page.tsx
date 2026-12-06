import { PageHeader } from "@/components/shell/page-header";
import { Dashboard } from "@/components/runs/dashboard";

export default function HomePage() {
  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Migrate shop data"
        description="Bring a shop's old data into Autoworx. Nothing is saved until you confirm."
      />
      <Dashboard />
    </div>
  );
}
