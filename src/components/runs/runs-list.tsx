"use client";

import { RefreshCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox, Select } from "@/components/ui/input";
import { useCompany } from "@/components/shell/company-store";
import { ENTITY_META } from "@/lib/entities/meta";
import { RunsTable } from "./runs-table";
import { useRuns } from "./use-runs";

const statuses = [
  { value: "completed", label: "Completed" },
  { value: "failed", label: "Failed" },
  { value: "running", label: "Running" },
  { value: "rolled-back", label: "Rolled back" },
];

export function RunsList() {
  const { runs, error, loading, reload } = useRuns();
  const { companyId } = useCompany();
  const [entity, setEntity] = useState("");
  const [status, setStatus] = useState("");
  const [thisCompany, setThisCompany] = useState(false);

  const filtered =
    runs?.filter(
      (r) =>
        (!entity || r.entity === entity) &&
        (!status || r.status === status) &&
        (!thisCompany || r.companyId === companyId),
    ) ?? null;

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
        <Select
          aria-label="Filter by entity"
          className="w-40"
          value={entity}
          onChange={setEntity}
          placeholder="All entities"
          options={ENTITY_META.map((e) => ({ value: e.key, label: e.label }))}
        />
        <Select
          aria-label="Filter by status"
          className="w-36"
          value={status}
          onChange={setStatus}
          placeholder="Any status"
          options={statuses}
        />
        <Checkbox checked={thisCompany} onChange={setThisCompany} label="Selected company only" />
        <span className="ml-auto text-xs text-muted tnum">
          {filtered ? `${filtered.length} of ${runs?.length ?? 0}` : ""}
        </span>
        <Button size="sm" variant="ghost" icon={<RefreshCw />} onClick={() => void reload()} loading={loading}>
          Refresh
        </Button>
      </div>
      {error ? (
        <p role="alert" className="px-4 py-6 text-[13px] text-danger">
          Could not load runs: {error}
        </p>
      ) : (
        <RunsTable runs={filtered} loading={loading} />
      )}
    </Card>
  );
}
