"use client";

import clsx from "clsx";
import { Activity, BookOpen, Check, History, LayoutGrid, Layers } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useRuns } from "@/components/runs/use-runs";
import { useCompany } from "./company-store";
import { ENTITY_META } from "@/lib/entities/meta";
import { orderEntities } from "./order";

const entities = orderEntities(ENTITY_META);

function NavLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={clsx(
        "flex h-9 items-center gap-3 rounded-lg px-3 text-[13px] transition-colors focus-ring [&_svg]:size-4",
        active
          ? "bg-white/10 font-medium text-white"
          : "text-white/65 hover:bg-white/5 hover:text-white",
      )}
    >
      {children}
    </Link>
  );
}

export function Sidebar() {
  const path = usePathname();
  const { runs, reload } = useRuns();
  const { companyId } = useCompany();
  useEffect(() => void reload(), [path, reload]);
  // Same rule as the dashboard: an entity is done when its latest run for this company completed.
  const done = new Set(
    entities.filter((e) => runs?.find((r) => r.entity === e.key && r.companyId === companyId)?.status === "completed").map((e) => e.key),
  );
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-sidebar text-white md:flex">
      <Link href="/" className="flex items-center gap-3 px-5 py-6 focus-ring">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-accent text-accent-fg shadow-lg shadow-accent/30">
          <Activity className="size-[18px]" />
        </span>
        <span className="min-w-0">
          <span className="block text-base font-semibold leading-tight tracking-tight">Autoworx</span>
          <span className="block text-xs text-white/50">Data migrator</span>
        </span>
      </Link>
      <nav aria-label="Main" className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
        <div className="space-y-0.5">
          <NavLink href="/" active={path === "/"}>
            <LayoutGrid /> Home
          </NavLink>
          <NavLink href="/bulk" active={path === "/bulk"}>
            <Layers /> Bulk import
          </NavLink>
          <NavLink href="/runs" active={path.startsWith("/runs")}>
            <History /> History
          </NavLink>
          <NavLink href="/guide" active={path === "/guide"}>
            <BookOpen /> Guide
          </NavLink>
        </div>
        <div>
          <p className="px-3 pb-2 text-[11px] font-medium text-white/40">One at a time</p>
          <ol className="relative space-y-0.5">
            <span aria-hidden className="absolute bottom-4 left-[20.5px] top-4 w-px bg-white/10" />
            {entities.map((e) => {
              const active = path === `/import/${e.key}`;
              return (
                <li key={e.key} className="relative">
                  <NavLink href={`/import/${e.key}`} active={active}>
                    <span
                      className={clsx(
                        "relative z-10 grid size-[18px] place-items-center rounded-full border text-[10px] font-medium tnum",
                        active
                          ? "border-accent bg-accent text-accent-fg"
                          : done.has(e.key)
                            ? "border-accent/70 bg-sidebar text-accent"
                            : "border-white/25 bg-sidebar text-white/60",
                      )}
                    >
                      {done.has(e.key) && !active ? <Check className="!size-2.5" strokeWidth={3} aria-label="imported" /> : e.step}
                    </span>
                    {e.label}
                  </NavLink>
                </li>
              );
            })}
          </ol>
        </div>
      </nav>
    </aside>
  );
}
