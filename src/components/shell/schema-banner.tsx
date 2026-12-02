"use client";

import { TriangleAlert } from "lucide-react";
import { useMeta } from "./use-meta";

export function SchemaBanner() {
  const { meta, error } = useMeta();
  if (error)
    return (
      <div role="alert" className="flex items-center gap-2 border-b border-danger/25 bg-danger/10 px-6 py-2 text-xs text-danger">
        <TriangleAlert className="size-3.5 shrink-0" />
        Could not load migrator metadata: {error}
      </div>
    );
  if (!meta?.platformSchemaHash || meta.platformSchemaHash === meta.schemaHash) return null;
  return (
    <div role="alert" className="flex items-center gap-2 border-b border-warning/25 bg-warning/10 px-6 py-2 text-xs text-warning">
      <TriangleAlert className="size-3.5 shrink-0" />
      <span>
        The platform schema has changed since this migrator last synced. Run{" "}
        <code className="rounded bg-warning/15 px-1 font-mono">yarn schema:sync</code> before importing.
      </span>
    </div>
  );
}
