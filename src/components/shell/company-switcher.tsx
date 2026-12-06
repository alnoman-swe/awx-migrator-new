"use client";

import clsx from "clsx";
import { Building2, Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useBulk } from "@/components/bulk/bulk-store";
import { useCompany, useCompanyStore } from "./company-store";
import { useMeta } from "./use-meta";

export function CompanySwitcher() {
  const { meta, error } = useMeta();
  const { companyId, setCompanyId } = useCompany();
  const [open, setOpen] = useState(false);
  const busy = useBulk((s) => s.busy); // never switch target company mid-import
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    void useCompanyStore.persist.rehydrate();
  }, []);

  useEffect(() => {
    if (!meta) return;
    const ids = meta.companies.map((c) => c.id);
    if (companyId === null || !ids.includes(companyId)) setCompanyId(ids[0] ?? null);
  }, [meta, companyId, setCompanyId]);

  // Close on outside click; scroll the selected item into view when opening.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    listRef.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
    listRef.current?.focus();
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  if (error) return <span className="text-xs text-danger" title={error}>Companies unavailable</span>;

  const companies = meta?.companies ?? [];
  const current = companies.find((c) => c.id === companyId);
  const pick = (id: number) => {
    setCompanyId(id);
    setOpen(false);
  };

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape" || e.key === "Enter") return setOpen(false);
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = companies.findIndex((c) => c.id === companyId);
    const next = companies[Math.min(companies.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) setCompanyId(next.id);
    requestAnimationFrame(() =>
      listRef.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest" }),
    );
  };

  return (
    <div ref={rootRef} className="relative flex items-center gap-2">
      <Building2 className="size-3.5 text-muted" aria-hidden />
      <button
        type="button"
        aria-label="Target company"
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={!meta || busy}
        title={busy ? "Locked while an import or dry run is running" : undefined}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 w-60 items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium text-fg shadow-sm transition-colors hover:border-line-strong focus-ring disabled:opacity-50"
      >
        <span className={clsx("truncate", !current && "text-faint")}>
          {current ? current.name : meta ? "Select company" : "Loading companies…"}
        </span>
        <ChevronDown className="size-3.5 shrink-0 text-muted" aria-hidden />
      </button>
      {open && (
        <ul
          ref={listRef}
          role="listbox"
          tabIndex={-1}
          onKeyDown={onListKey}
          className="absolute right-0 top-full z-50 mt-1 max-h-72 w-72 overflow-y-auto rounded-md border border-line bg-surface p-1 shadow-overlay outline-none"
        >
          {companies.map((c) => {
            const selected = c.id === companyId;
            return (
              <li
                key={c.id}
                role="option"
                aria-selected={selected}
                onClick={() => pick(c.id)}
                className={clsx(
                  "flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-[13px] hover:bg-surface-2",
                  selected ? "text-fg font-medium" : "text-muted",
                )}
              >
                <Check className={clsx("size-3.5 shrink-0", selected ? "text-accent" : "invisible")} aria-hidden />
                <span className="truncate">{c.name}</span>
                <span className="ml-auto font-mono text-[11px] text-faint">#{c.id}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
