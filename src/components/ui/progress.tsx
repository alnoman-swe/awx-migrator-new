import clsx from "clsx";
import type { Tone } from "./badge";

const bars: Record<Tone, string> = {
  neutral: "bg-muted",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-accent",
};

export function Progress({
  value,
  max,
  tone = "info",
  className,
  label,
}: {
  value: number;
  max: number;
  tone?: Tone;
  className?: string;
  label?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-label={label}
      className={clsx("h-1.5 w-full overflow-hidden rounded-full bg-surface-2", className)}
    >
      <div
        className={clsx("h-full rounded-full transition-[width] duration-300 ease-out", bars[tone])}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
