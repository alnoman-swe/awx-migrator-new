import { PageHeader } from "@/components/shell/page-header";
import { DbTarget } from "@/components/shell/db-target";
import { BulkImport } from "@/components/bulk/bulk-import";

export default function BulkPage() {
  return (
    <div className="mx-auto max-w-7xl px-6 py-8">
      <PageHeader
        title="Bulk import"
        description="Drop one workbook (or several files) and import everything in one go. Existing records are matched, never duplicated."
      />
      <BulkImport dbTarget={<DbTarget />} />
    </div>
  );
}
