"use client";

import { TriangleAlert } from "lucide-react";
import { useMeta } from "./use-meta";

export function SchemaBanner() {
  const { meta, error } = useMeta();
  if (error)
    return (
      <div role="alert" className="flex items-center gap-2 mx-6 mt-6 bg-danger px-5 py-3 text-sm font-medium text-white">
        <TriangleAlert className="size-4 shrink-0" />
        Could not load migrator metadata: {error}
      </div>
    );
  if (!meta?.platformSchemaHash || meta.platformSchemaHash === meta.schemaHash) return null;
  return (
    <div role="alert" className="flex items-center gap-2 mx-6 mt-6 bg-accent px-5 py-3 text-sm font-medium text-accent-fg">
      <TriangleAlert className="size-4 shrink-0" />
      <span>
        The platform schema has changed since this migrator last synced. Run{" "}
        <code className="rounded bg-white/20 px-1 font-mono">npm run schema:sync</code> before importing.
      </span>
    </div>
  );
}
