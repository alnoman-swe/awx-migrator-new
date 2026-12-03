import clsx from "clsx";
import type { ReactNode } from "react";
import { toneText, type Tone } from "./badge";

export function Stat({
  label,
  value,
  tone = "neutral",
  className,
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <div className={clsx("min-w-0", className)}>
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">{label}</div>
      <div
        className={clsx(
          "mt-1 font-mono text-xl font-medium tabular-nums",
          tone === "neutral" ? "text-fg" : toneText[tone],
        )}
      >
        {value}
      </div>
    </div>
  );
}
