import { Badge, type Tone } from "@/components/ui/badge";
import { ENTITY_META } from "@/lib/entities/meta";
import type { EntityKey, RunRecord } from "@/lib/types";

const statusTone: Record<RunRecord["status"], Tone> = {
  running: "info",
  completed: "success",
  failed: "danger",
  "rolled-back": "neutral",
};

const statusLabel: Record<RunRecord["status"], string> = {
  running: "Running",
  completed: "Completed",
  failed: "Failed",
  "rolled-back": "Rolled back",
};

export function StatusBadge({ status }: { status: RunRecord["status"] }) {
  return <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>;
}

export function entityLabel(key: EntityKey) {
  return ENTITY_META.find((e) => e.key === key)?.label ?? key;
}

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const units: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

export function relativeTime(iso: string) {
  const diff = new Date(iso).getTime() - Date.now();
  for (const [unit, ms] of units) {
    if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
  }
  return "just now";
}

export function absoluteTime(iso: string) {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function duration(r: Pick<RunRecord, "startedAt" | "finishedAt">) {
  if (!r.finishedAt) return null;
  const s = Math.round((new Date(r.finishedAt).getTime() - new Date(r.startedAt).getTime()) / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

export function Counts({ counts }: { counts: RunRecord["counts"] }) {
  const parts: [number, string, string][] = [
    [counts.created, "created", "text-success"],
    [counts.updated, "updated", "text-info"],
    [counts.skipped, "skipped", "text-muted"],
    [counts.error, "errors", "text-danger"],
  ];
  return (
    <span className="inline-flex gap-3 font-mono text-xs tnum">
      {parts.map(([n, label, cls]) => (
        <span key={label} title={`${n} ${label}`} className={n ? cls : "text-faint"}>
          {n.toLocaleString()}
          <span className="sr-only"> {label}</span>
        </span>
      ))}
    </span>
  );
}
