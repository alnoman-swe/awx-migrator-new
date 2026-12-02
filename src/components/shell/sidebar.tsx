"use client";

import clsx from "clsx";
import { BookOpen, DatabaseZap, History, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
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
        "flex h-7 items-center gap-2 rounded-md px-2 text-[13px] transition-colors focus-ring [&_svg]:size-3.5",
        active ? "bg-surface-2 font-medium text-fg" : "text-muted hover:bg-surface-2/60 hover:text-fg",
      )}
    >
      {children}
    </Link>
  );
}

export function Sidebar() {
  const path = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-line bg-surface md:flex">
      <Link href="/" className="flex h-12 items-center gap-2 border-b border-line px-4 focus-ring">
        <span className="grid size-6 place-items-center rounded-md bg-accent text-accent-fg">
          <DatabaseZap className="size-3.5" />
        </span>
        <span className="text-[13px] font-semibold tracking-tight">Autoworx Migrator</span>
      </Link>
      <nav aria-label="Main" className="flex-1 space-y-5 overflow-y-auto px-2 py-3">
        <div className="space-y-0.5">
          <NavLink href="/" active={path === "/"}>
            <LayoutGrid /> Dashboard
          </NavLink>
          <NavLink href="/runs" active={path.startsWith("/runs")}>
            <History /> Run history
          </NavLink>
          <NavLink href="/guide" active={path === "/guide"}>
            <BookOpen /> Guide &amp; AI help
          </NavLink>
        </div>
        <div>
          <p className="px-2 pb-1.5 text-xs font-medium text-faint">Import, in order</p>
          <ol className="relative space-y-0.5">
            <span aria-hidden className="absolute bottom-3 left-[17px] top-3 w-px bg-line" />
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
                          : "border-line-strong bg-surface text-muted",
                      )}
                    >
                      {e.step}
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
