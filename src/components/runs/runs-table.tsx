"use client";

import { FileSpreadsheet, History } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/ui/empty";
import { useMeta } from "@/components/shell/use-meta";
import type { RunSummary } from "@/lib/api-client";
import { Counts, StatusBadge, absoluteTime, entityLabel, relativeTime } from "./run-format";

const th = "h-8 px-4 text-left text-xs font-medium text-muted whitespace-nowrap";
const td = "h-10 px-4 whitespace-nowrap";

export function RunsTable({ runs, loading }: { runs: RunSummary[] | null; loading?: boolean }) {
  const router = useRouter();
  const { meta } = useMeta();
  const companyName = (id: number) => meta?.companies.find((c) => c.id === id)?.name ?? `#${id}`;

  if (!runs && loading)
    return (
      <div className="space-y-2 p-4" aria-busy>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-8 animate-pulse rounded bg-surface-2" />
        ))}
      </div>
    );

  if (!runs?.length)
    return (
      <EmptyState
        icon={<History />}
        title="No runs yet"
        description="Committed imports show up here with their counts, errors and a rollback option."
      />
    );

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[13px]">
        <thead className="border-b border-line">
          <tr>
            <th className={th}>Entity</th>
            <th className={th}>File</th>
            <th className={th}>Company</th>
            <th className={th}>Status</th>
            <th className={th}>
              <span title="Created / updated / skipped / errors">Results</span>
            </th>
            <th className={`${th} text-right`}>Started</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr
              key={r.id}
              onClick={() => router.push(`/runs/${r.id}`)}
              className="cursor-pointer border-b border-line last:border-0 hover:bg-surface-2/60"
            >
              <td className={`${td} font-medium`}>
                <Link href={`/runs/${r.id}`} className="rounded focus-ring" onClick={(e) => e.stopPropagation()}>
                  {entityLabel(r.entity)}
                </Link>
              </td>
              <td className={`${td} max-w-[16rem] text-muted`}>
                <span className="flex items-center gap-1.5 truncate" title={r.fileName}>
                  <FileSpreadsheet className="size-3.5 shrink-0 text-faint" aria-hidden />
                  <span className="truncate">{r.fileName}</span>
                </span>
              </td>
              <td className={`${td} text-muted`}>{companyName(r.companyId)}</td>
              <td className={td}>
                <StatusBadge status={r.status} />
              </td>
              <td className={td}>
                <Counts counts={r.counts} />
              </td>
              <td className={`${td} text-right text-muted`} title={absoluteTime(r.startedAt)}>
                {relativeTime(r.startedAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
