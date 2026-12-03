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
        "flex h-10 items-center gap-3 border-l-2 px-3 text-sm transition-colors focus-ring [&_svg]:size-[18px]",
        active
          ? "border-accent bg-sidebar-2 font-medium text-white"
          : "border-transparent text-white/75 hover:bg-sidebar-2/60 hover:text-white",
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
      <Link href="/" className="flex items-center gap-3 px-6 py-7 focus-ring">
        <span className="grid size-10 shrink-0 place-items-center bg-accent text-accent-fg">
          <Activity className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-lg font-bold leading-tight tracking-tight">Autoworx</span>
          <span className="block text-[10px] font-medium uppercase tracking-[0.25em] text-white/60">Migration engine</span>
        </span>
      </Link>
      <nav aria-label="Main" className="flex-1 space-y-6 overflow-y-auto px-2 pb-4">
        <div className="space-y-0.5">
          <NavLink href="/" active={path === "/"}>
            <LayoutGrid /> Dashboard
          </NavLink>
          <NavLink href="/bulk" active={path === "/bulk"}>
            <Layers /> Bulk import (sheet / files)
          </NavLink>
          <NavLink href="/runs" active={path.startsWith("/runs")}>
            <History /> Run history
          </NavLink>
          <NavLink href="/guide" active={path === "/guide"}>
            <BookOpen /> Guide &amp; AI help
          </NavLink>
        </div>
        <div>
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">Import, in order</p>
          <ol className="relative space-y-0.5">
            <span aria-hidden className="absolute bottom-4 left-[22px] top-4 w-px bg-white/15" />
            {entities.map((e) => {
              const active = path === `/import/${e.key}`;
              return (
                <li key={e.key} className="relative">
                  <NavLink href={`/import/${e.key}`} active={active}>
                    <span
                      className={clsx(
                        "relative z-10 grid size-[18px] place-items-center rounded-full border font-mono text-[10px] tnum",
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
