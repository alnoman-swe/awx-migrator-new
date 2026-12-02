"use client";

import { CircleCheck, Download, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import type { RowResult } from "@/lib/types";

const PAGE = 200;

function csvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function downloadErrorsCsv(errors: RowResult[], fileName: string) {
  const lines = [
    ["row", "field", "message"].join(","),
    ...errors.map((e) => [e.index + 2, e.field ?? "", e.message ?? ""].map(csvCell).join(",")),
  ];
  const url = URL.createObjectURL(new Blob([lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  a.click();
  URL.revokeObjectURL(url);
}

export function ErrorTable({ errors, fileName }: { errors: RowResult[]; fileName: string }) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const sorted = useMemo(() => [...errors].sort((a, b) => a.index - b.index), [errors]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return sorted;
    return sorted.filter((e) =>
      `${e.index + 2} ${e.field ?? ""} ${e.message ?? ""}`.toLowerCase().includes(needle),
    );
  }, [sorted, q]);

  return (
    <Card>
      <CardHeader
        title={`Row errors (${errors.length.toLocaleString()})`}
        description="Rows the database rejected. Row numbers are spreadsheet lines (the header is line 1)."
        actions={
          errors.length > 0 && (
            <Button
              size="sm"
              icon={<Download />}
              onClick={() => downloadErrorsCsv(sorted, `${fileName.replace(/\.[^.]+$/, "")}-errors.csv`)}
            >
              Download CSV
            </Button>
          )
        }
      />
      {errors.length === 0 ? (
        <EmptyState icon={<CircleCheck />} title="No row errors" description="Every row in this run was written or skipped cleanly." />
      ) : (
        <>
          <div className="relative border-b border-line px-4 py-2">
            <Search className="pointer-events-none absolute left-6 top-1/2 size-3.5 -translate-y-1/2 text-faint" aria-hidden />
            <Input
              aria-label="Filter errors"
              placeholder="Filter by row, field or message"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="pl-7"
            />
          </div>
          <div className="max-h-[28rem] overflow-auto">
            <table className="w-full border-collapse text-[13px]">
              <thead className="sticky top-0 bg-surface">
                <tr className="border-b border-line text-left text-xs text-muted">
                  <th className="h-8 w-20 px-4 font-medium">Row</th>
                  <th className="h-8 w-48 px-4 font-medium">Field</th>
                  <th className="h-8 px-4 font-medium">Message</th>
                </tr>
              </thead>
              <tbody>
                {shown.slice(0, limit).map((e, i) => (
                  <tr key={`${e.index}-${e.field}-${i}`} className="border-b border-line align-top last:border-0">
                    <td className="px-4 py-2 font-mono text-xs text-muted tnum">{e.index + 2}</td>
                    <td className="px-4 py-2 font-mono text-xs">{e.field ?? <span className="text-faint">row</span>}</td>
                    <td className="break-words px-4 py-2 text-danger">{e.message ?? "Unknown error"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {shown.length === 0 && <p className="px-4 py-6 text-center text-xs text-muted">No errors match “{q}”.</p>}
          </div>
          {shown.length > limit && (
            <div className="border-t border-line px-4 py-2 text-center">
              <Button size="sm" variant="ghost" onClick={() => setLimit((l) => l + PAGE * 5)}>
                Show more ({(shown.length - limit).toLocaleString()} hidden)
              </Button>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
