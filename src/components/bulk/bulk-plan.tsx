"use client";

import clsx from "clsx";
import { ExternalLink, FileDown, Sparkles, Wrench } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useAiEnabled } from "@/components/shell/use-meta";
import { download } from "@/components/wizard/download";
import { toCsv } from "@/lib/csv";
import { ENTITY_META } from "@/lib/entities/meta";
import type { Step } from "@/lib/bulk/plan";
import type { EntityKey, RowResult } from "@/lib/types";
import type { Session } from "@/store/import-store";
import { issuesOf, useBulk, type StepRun } from "./bulk-store";

const OPTIONS = [{ value: "", label: "Don't import" }, ...ENTITY_META.map((m) => ({ value: m.key, label: m.label }))];

function openInWizard(step: Step, router: ReturnType<typeof useRouter>) {
  const session: Session = {
    entity: step.entity!, step: 2, fileName: step.tab, sheets: [], sheet: null, headers: step.headers, raw: step.rows,
    mappings: step.mappings, aiFields: [], aiNotes: [], edits: step.edits ?? {}, excluded: step.excluded ?? [], strategy: "skip", policy: "skip-bad-rows",
    dryRun: null, commit: null, version: 0,
  };
  try {
    sessionStorage.setItem(`awx-import:${step.entity}`, JSON.stringify(session));
    router.push(`/import/${step.entity}`);
  } catch {
    alert("This tab is too large to hand over to the wizard. Download its problem rows instead.");
  }
}

function problemCsv(step: Step, run: StepRun) {
  const bad = run.results.filter((r) => r.status === "error");
  download(`${step.tab}-problems.csv`, toCsv(bad.map((r) => ({ Problem: r.message ?? "", Field: r.field ?? "", ...step.rows[r.index] }))));
}

type Shown = "created" | "skipped" | null;

/** A count badge that toggles the list of its rows. */
function Pick({ n, tone, label, on, onClick }: { n: number; tone: "success" | "info"; label: string; on: boolean; onClick: () => void }) {
  if (!n) return <Badge tone={tone}>0 {label}</Badge>;
  return (
    <button type="button" onClick={onClick} aria-expanded={on} title={on ? "Hide rows" : "Show rows"} className={clsx("rounded focus-ring", on && "ring-2 ring-accent/40")}>
      <Badge tone={tone} className="cursor-pointer underline decoration-dotted underline-offset-2">{n} {label}</Badge>
    </button>
  );
}

function Status({ run, shown, onShow }: { run?: StepRun; shown: Shown; onShow: (s: Shown) => void }) {
  if (!run || run.phase === "idle") return <span className="text-faint">—</span>;
  if (run.phase === "running") return <Progress value={run.done} max={run.total || 1} label="Progress" className="w-32" />;
  if (run.phase === "waiting") return <span className="text-xs text-muted">{run.message}</span>;
  if (run.phase === "failed") return <span className="text-xs text-danger">{run.message}</span>;
  const c = run.counts;
  const verb = run.phase === "checked" ? "new" : "added";
  return (
    <div className="flex flex-wrap gap-1">
      <Pick n={c?.created ?? 0} tone="success" label={verb} on={shown === "created"} onClick={() => onShow(shown === "created" ? null : "created")} />
      <Pick n={c?.skipped ?? 0} tone="info" label="exist" on={shown === "skipped"} onClick={() => onShow(shown === "skipped" ? null : "skipped")} />
      {!!c?.updated && <Badge>{c.updated} updated</Badge>}
      {!!c?.error && <Badge tone="danger">{c.error} failed</Badge>}
    </div>
  );
}

function Row({ step }: { step: Step }) {
  const router = useRouter();
  const ai = useAiEnabled();
  const { runs, setEntity, aiRemap, busy, say } = useBulk();
  const [open, setOpen] = useState(false);
  const [mapping, setMapping] = useState(false);
  const [shown, setShown] = useState<Shown>(null);
  const run = runs[step.id];
  const issues = useMemo(() => issuesOf(step), [step]);
  const mapped = step.mappings.filter((m) => m.source || m.transform === "constant");
  const errors = run?.results.filter((r) => r.status === "error") ?? [];

  return (
    <>
      <tr className="border-t border-line align-top">
        <td className="px-4 py-2.5">
          <div className="font-medium">{step.tab}</div>
          <div className="text-xs text-muted">{step.note}</div>
        </td>
        <td className="px-4 py-2.5">
          <Select value={step.entity ?? ""} onChange={(v) => setEntity(step.id, (v || null) as EntityKey | null)} options={OPTIONS} aria-label={`Entity for ${step.tab}`} disabled={busy} className="w-44" />
        </td>
        <td className="px-4 py-2.5 tnum">{step.rows.length.toLocaleString()}</td>
        <td className="px-4 py-2.5">
          {step.entity && (
            <button type="button" className="text-xs text-accent hover:underline" onClick={() => setOpen(!open)}>
              {mapped.length} matched
            </button>
          )}
        </td>
        <td className="px-4 py-2.5">
          {step.entity && (issues.badRows ? <Badge tone="danger">{issues.badRows} to fix</Badge> : <Badge tone="success">Ready</Badge>)}
        </td>
        <td className="px-4 py-2.5"><Status run={run} shown={shown} onShow={setShown} /></td>
        <td className="px-4 py-2.5">
          {step.entity && (
            <div className="flex flex-wrap justify-end gap-1">
              {ai && (
                <Button size="sm" variant="ghost" icon={<Sparkles />} loading={mapping} disabled={busy} title="Re-map these columns with Claude"
                  onClick={() => { setMapping(true); aiRemap(step.id).catch((e: Error) => say(`AI mapping failed: ${e.message}`, "migrator", "danger")).finally(() => setMapping(false)); }}>
                  AI map
                </Button>
              )}
              <Button size="sm" variant="ghost" icon={<Wrench />} disabled={busy} title="Open in the import wizard to fix cells" onClick={() => openInWizard(step, router)}>Fix</Button>
              {errors.length > 0 && <Button size="sm" variant="ghost" icon={<FileDown />} onClick={() => problemCsv(step, run!)}>Problems</Button>}
              {run?.runId && <Link href={`/runs/${run.runId}`} className="inline-flex h-7 items-center gap-1 px-2 text-xs text-accent hover:underline">Run <ExternalLink className="size-3" /></Link>}
            </div>
          )}
        </td>
      </tr>
      {open && (
        <tr className="bg-surface-2/40">
          <td colSpan={7} className="px-4 py-2.5 text-xs">
            {mapped.map((m) => (
              <span key={m.field} className="mr-3 inline-block">
                <b>{m.field}</b> ← {m.source ?? `"${m.constant}"`}
                {m.transform !== "trim" && m.transform !== "none" && <span className="text-faint"> ({m.transform})</span>}
              </span>
            ))}
          </td>
        </tr>
      )}
      {shown && run && <RowsPanel step={step} results={run.results.filter((r) => r.status === shown)} kind={shown} />}
      {errors.length > 0 && (
        <tr>
          <td colSpan={7} className="px-3 pb-2 text-xs text-danger">
            {errors.slice(0, 5).map((r) => (
              <div key={r.index}>{Object.values(step.rows[r.index] ?? {})[0]}: {r.message}</div>
            ))}
            {errors.length > 5 && <div>…and {errors.length - 5} more (click Problems to download)</div>}
          </td>
        </tr>
      )}
    </>
  );
}

/** Short label for a source row: its first few filled cells. */
const rowLabel = (row: Record<string, string> | undefined) =>
  Object.values(row ?? {}).filter((v) => String(v).trim()).slice(0, 3).join(" · ") || "(empty row)";

function RowsPanel({ step, results, kind }: { step: Step; results: RowResult[]; kind: "created" | "skipped" }) {
  const csv = () =>
    download(`${step.tab}-${kind === "skipped" ? "existing" : "new"}.csv`,
      toCsv(results.map((r) => ({ Row: r.index + 2, ...(kind === "skipped" ? { "Matched record": r.id ?? "", Note: r.message ?? "" } : {}), ...step.rows[r.index] }))));
  return (
    <tr className="bg-surface-2/40">
      <td colSpan={7} className="px-4 py-3">
        <div className="mb-2 flex items-center justify-between gap-2 text-xs">
          <span className="font-medium">
            {results.length} {kind === "skipped" ? "rows already exist in Autoworx and will be kept as they are" : "rows will be added"}
          </span>
          <Button size="sm" variant="ghost" icon={<FileDown />} onClick={csv}>Download CSV</Button>
        </div>
        <div className="max-h-64 overflow-auto rounded-lg border border-line bg-surface">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-surface text-left text-muted">
              <tr>
                <th className="px-3 py-1.5 font-medium">Row</th>
                <th className="px-3 py-1.5 font-medium">In your file</th>
                {kind === "skipped" && <th className="px-3 py-1.5 font-medium">Matched to</th>}
              </tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.index} className="border-t border-line">
                  <td className="px-3 py-1.5 tnum text-faint">{r.index + 2}</td>
                  <td className="px-3 py-1.5">{rowLabel(step.rows[r.index])}</td>
                  {kind === "skipped" && <td className="px-3 py-1.5 text-muted">{r.message ?? (r.id ? `#${r.id}` : "")}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </td>
    </tr>
  );
}

export function BulkPlan() {
  const steps = useBulk((s) => s.steps);
  if (!steps.length) return null;
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm">
      <table className="w-full text-[13px]">
        <thead className="bg-surface-2/60 text-left text-xs text-muted">
          <tr>
            {["Tab", "Import as", "Rows", "Columns", "Data", "Result", ""].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{h}</th>)}
          </tr>
        </thead>
        <tbody>{steps.map((s) => <Row key={s.id} step={s} />)}</tbody>
      </table>
    </div>
  );
}
