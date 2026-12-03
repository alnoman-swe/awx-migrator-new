import { PageHeader } from "@/components/shell/page-header";
import { DbTarget } from "@/components/shell/db-target";
import { BulkImport } from "@/components/bulk/bulk-import";

export default function BulkPage() {
  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Bulk import"
        description="Paste a Google Sheets link or drop several CSV / Excel files. Every tab is detected, linked and imported in dependency order; existing records are matched, not duplicated."
      />
      <BulkImport dbTarget={<DbTarget />} />
    </div>
  );
}
