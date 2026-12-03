"use client";

import clsx from "clsx";
import { Bot, Paperclip, SendHorizonal, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { parseCsvText, readWorkbook } from "@/lib/csv";
import type { Tab } from "@/lib/bulk/plan";
import { useBulk } from "./bulk-store";

const ACCEPT = ".csv,.tsv,.txt,.xlsx,.xls";
const base = (n: string) => n.replace(/\.[^.]+$/, "");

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

export function BulkChat() {
  const { messages, say, addTabs, busy } = useBulk();
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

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

  function send() {
    const t = text.trim();
    if (!t) return;
    setText("");
    say(t, "you");
    const url = t.match(/https?:\/\/docs\.google\.com\/spreadsheets\/\S+/)?.[0];
    if (url) void ingest("the Google Sheet", () => sheetTabs(url));
    else say("Paste a Google Sheets link (docs.google.com/spreadsheets/…) or attach CSV / Excel files with the paperclip.");
  }

  function files(list: FileList | null) {
    const fs = [...(list ?? [])];
    if (!fs.length) return;
    say(`Attached ${fs.map((f) => f.name).join(", ")}`, "you");
    void ingest(fs.length === 1 ? fs[0].name : `${fs.length} files`, async () => (await Promise.all(fs.map(fileTabs))).flat());
  }

  return (
    <div
      onDragOver={(e) => (e.preventDefault(), setOver(true))}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => (e.preventDefault(), setOver(false), files(e.dataTransfer.files))}
      className={clsx("flex h-[420px] flex-col rounded-lg border bg-surface", over ? "border-accent" : "border-line")}
    >
      <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={clsx("flex gap-2", m.role === "you" && "flex-row-reverse")}>
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-muted">
              {m.role === "you" ? <User className="size-3.5" /> : <Bot className="size-3.5" />}
            </span>
            <p
              className={clsx(
                "max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-[13px] leading-5",
                m.role === "you" ? "bg-accent text-accent-fg" : "bg-surface-2",
                m.tone === "danger" && "text-danger",
                m.tone === "success" && "text-success",
              )}
            >
              {m.text}
            </p>
          </div>
        ))}
        {loading && <p className="text-xs text-muted">Reading…</p>}
        <div ref={endRef} />
      </div>
      <form
        className="flex items-center gap-2 border-t border-line p-2"
        onSubmit={(e) => (e.preventDefault(), send())}
      >
        <input ref={fileRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => (files(e.target.files), (e.target.value = ""))} />
        <Button variant="ghost" size="sm" icon={<Paperclip />} aria-label="Attach CSV or Excel files" onClick={() => fileRef.current?.click()} disabled={busy} />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Paste a Google Sheets link, or drop CSV / Excel files here…"
          aria-label="Message"
          className="h-8 flex-1 rounded-md border border-line bg-surface px-3 text-[13px] outline-none focus:border-accent"
          disabled={busy}
        />
        <Button type="submit" variant="primary" size="sm" icon={<SendHorizonal />} loading={loading} disabled={busy || !text.trim()}>
          Send
        </Button>
      </form>
    </div>
  );
}
