"use client";

import clsx from "clsx";
import { Link2, UploadCloud } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseCsvText, readWorkbook } from "@/lib/csv";
import type { Tab } from "@/lib/bulk/plan";
import { useBulk } from "./bulk-store";

const ACCEPT = ".csv,.tsv,.txt,.xlsx,.xls";
const base = (n: string) => n.replace(/\.[^.]+$/, "");
const SHEET_URL = /https?:\/\/docs\.google\.com\/spreadsheets\/\S+/;

async function fileTabs(file: File): Promise<Tab[]> {
  if (/\.(xlsx|xls|xlsm)$/i.test(file.name)) {
    const sheets = await readWorkbook(await file.arrayBuffer());
    return sheets.map((s) => ({ ...s, name: sheets.length === 1 ? base(file.name) : s.name }));
  }
  const p = parseCsvText(await file.text(), /\.tsv$/i.test(file.name) ? "\t" : undefined);
  return [{ name: base(file.name), headers: p.headers, rows: p.rows }];
}

async function sheetTabs(url: string): Promise<Tab[]> {
  const res = await fetch(new URL("/api/bulk/sheet", window.location.origin).href, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${res.status}`);
  return readWorkbook(await res.arrayBuffer());
}

/** Drop zone + Google Sheets link. The latest status message from the store is shown underneath. */
export function BulkDrop() {
  const { messages, say, addTabs, busy, steps } = useBulk();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [over, setOver] = useState(false);
  const last = messages.length > 1 ? messages[messages.length - 1] : null;
  const compact = steps.length > 0;

  async function ingest(label: string, load: () => Promise<Tab[]>) {
    setLoading(true);
    try {
      const tabs = await load();
      if (!tabs.length) throw new Error("No data rows found.");
      addTabs(tabs, label);
    } catch (e) {
      say(`Could not read ${label}: ${(e as Error).message}`, "migrator", "danger");
    } finally {
      setLoading(false);
    }
  }

  function files(list: FileList | null) {
    const fs = [...(list ?? [])];
    if (fs.length) void ingest(fs.length === 1 ? fs[0].name : `${fs.length} files`, async () => (await Promise.all(fs.map(fileTabs))).flat());
  }

  function submitUrl() {
    const link = url.trim().match(SHEET_URL)?.[0];
    if (!link) return say("That doesn't look like a Google Sheets link.", "migrator", "danger");
    setUrl("");
    void ingest("the Google Sheet", () => sheetTabs(link));
  }

  return (
    <div className="space-y-2">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <label
          onDragOver={(e) => (e.preventDefault(), setOver(true))}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => (e.preventDefault(), setOver(false), files(e.dataTransfer.files))}
          className={clsx(
            "flex cursor-pointer items-center justify-center gap-4 rounded-2xl border-2 border-dashed px-6 text-left transition-colors focus-within:ring-2 focus-within:ring-accent/60",
            compact ? "py-5" : "py-12",
            over ? "border-accent bg-accent/5" : "border-line-strong bg-surface hover:border-accent/60",
            busy && "pointer-events-none opacity-60",
          )}
        >
          <input type="file" multiple accept={ACCEPT} className="sr-only" disabled={busy} onChange={(e) => (files(e.target.files), (e.target.value = ""))} />
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-accent/10 text-accent">
            <UploadCloud className="size-6" aria-hidden />
          </span>
          <span>
            <span className="block text-[15px] font-medium">
              {loading ? "Reading…" : compact ? "Add more files" : "Drop your workbook or files here"}
            </span>
            <span className="block text-[13px] text-muted">
              or <span className="font-medium text-accent">browse</span> · Excel or CSV
            </span>
          </span>
        </label>

        <form
          onSubmit={(e) => (e.preventDefault(), submitUrl())}
          className="flex flex-col justify-center gap-2 rounded-2xl border border-line bg-surface p-4"
        >
          <span className="flex items-center gap-2 text-[13px] font-medium">
            <Link2 className="size-4 text-accent" aria-hidden /> Or use a Google Sheet
          </span>
          <div className="flex gap-2">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste the sheet link" aria-label="Google Sheets link" disabled={busy} />
            <Button type="submit" variant="primary" loading={loading} disabled={busy || !url.trim()}>
              Load
            </Button>
          </div>
        </form>
      </div>
      {last && (
        <p
          aria-live="polite"
          className={clsx(
            "whitespace-pre-wrap rounded-lg px-3 py-2 text-[13px]",
            last.tone === "danger" ? "bg-danger/10 text-danger" : last.tone === "success" ? "bg-success/10 text-success" : "bg-surface-2 text-muted",
          )}
        >
          {last.text}
        </p>
      )}
    </div>
  );
}
