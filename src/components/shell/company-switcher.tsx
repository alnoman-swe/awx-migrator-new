"use client";

import { Building2 } from "lucide-react";
import { useEffect } from "react";
import { Select } from "@/components/ui/input";
import { useCompany, useCompanyStore } from "./company-store";
import { useMeta } from "./use-meta";

export function CompanySwitcher() {
  const { meta, error } = useMeta();
  const { companyId, setCompanyId } = useCompany();

  useEffect(() => {
    void useCompanyStore.persist.rehydrate();
  }, []);

  useEffect(() => {
    if (!meta) return;
    const ids = meta.companies.map((c) => c.id);
    if (companyId === null || !ids.includes(companyId)) setCompanyId(ids[0] ?? null);
  }, [meta, companyId, setCompanyId]);

  if (error) return <span className="text-xs text-danger" title={error}>Companies unavailable</span>;

  return (
    <div className="flex items-center gap-2">
      <Building2 className="size-3.5 text-muted" aria-hidden />
      <Select
        aria-label="Target company"
        className="w-56"
        value={companyId === null ? "" : String(companyId)}
        onChange={(v) => setCompanyId(v ? Number(v) : null)}
        placeholder={meta ? "Select company" : "Loading companies…"}
        options={(meta?.companies ?? []).map((c) => ({ value: String(c.id), label: `${c.name}  #${c.id}` }))}
      />
    </div>
  );
}
