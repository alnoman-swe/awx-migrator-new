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
      <div className="text-xs text-muted">{label}</div>
      <div
        className={clsx(
          "mt-0.5 font-mono text-lg font-medium tabular-nums",
          tone === "neutral" ? "text-fg" : toneText[tone],
        )}
      >
        {value}
      </div>
    </div>
  );
}
