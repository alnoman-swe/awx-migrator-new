import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty";
import { Layers } from "lucide-react";
import type { JournalEntry } from "@/lib/types";

export function JournalSummary({ journal }: { journal?: JournalEntry[] }) {
  const byModel = new Map<string, { created: number; updated: number }>();
  for (const j of journal ?? []) {
    const m = byModel.get(j.model) ?? { created: 0, updated: 0 };
    m[j.op === "create" ? "created" : "updated"]++;
    byModel.set(j.model, m);
  }
  const rows = [...byModel].sort((a, b) => b[1].created + b[1].updated - (a[1].created + a[1].updated));

  return (
    <Card>
      <CardHeader
        title="Database writes"
        description="Rows written per table. Rollback deletes created rows and restores updated ones."
      />
      {rows.length === 0 ? (
        <EmptyState icon={<Layers />} title="Nothing written" description="This run made no changes to the database." />
      ) : (
        <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-xs text-muted">
              <th className="h-8 px-4 font-medium">Table</th>
              <th className="h-8 px-4 text-right font-medium">Created</th>
              <th className="h-8 px-4 text-right font-medium">Updated</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([model, c]) => (
              <tr key={model} className="border-b border-line last:border-0">
                <td className="h-9 break-all px-4 font-mono text-xs">{model}</td>
                <td className="h-9 px-4 text-right font-mono text-xs tnum">{c.created.toLocaleString()}</td>
                <td className="h-9 px-4 text-right font-mono text-xs tnum">{c.updated.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </Card>
  );
}
