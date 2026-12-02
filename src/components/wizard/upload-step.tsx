"use client";

import clsx from "clsx";
import { Download, FileSpreadsheet, UploadCloud } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { parseFile, toCsv } from "@/lib/csv";
import { autoMap } from "@/lib/automap";
import { useImport } from "@/store/import-store";
import { download } from "./download";
import { fmt, useMeta } from "./derive";
import { StepFooter } from "./step-footer";
import { RawPreview } from "./raw-preview";

const ACCEPT = ".csv,.tsv,.txt,.xlsx,.xls";

export function UploadStep() {
  const meta = useMeta();
  const { toast } = useToast();
  const s = useImport();
  const fileRef = useRef<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  async function ingest(file: File, sheet?: string) {
    setBusy(true);
    try {
      const res = await parseFile(file, sheet);
      if (!res.rows.length) throw new Error("No data rows found below the header row.");
      fileRef.current = file;
      const mappings = autoMap(res.headers, meta.fields, res.rows.slice(0, 20));
      s.setFile({
        fileName: file.name,
        sheets: res.sheetNames ?? [],
        sheet: sheet ?? res.sheetNames?.[0] ?? null,
        headers: res.headers,
        raw: res.rows,
        mappings,
      });
      const mapped = mappings.filter((m) => m.source).length;
      toast({ title: `Loaded ${fmt(res.rows.length)} rows`, description: `Auto-mapped ${mapped} of ${meta.fields.length} fields.`, tone: "success" });
    } catch (e) {
      toast({ title: `Could not read ${file.name}`, description: (e as Error).message, tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  function templateCsv() {
    const row = Object.fromEntries(meta.fields.map((f) => [f.key, f.example ?? ""]));
    download(`${meta.key}-template.csv`, toCsv([row]));
  }

  return (
    <>
      <div className="mx-auto grid w-full max-w-[1400px] flex-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              const f = e.dataTransfer.files[0];
              if (f) void ingest(f);
            }}
            className={clsx(
              "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 text-center transition-colors focus-within:ring-2 focus-within:ring-accent/60",
              s.raw.length ? "py-8" : "py-20",
              over ? "border-accent bg-accent/5" : "border-line-strong bg-surface hover:border-accent/60",
            )}
          >
            <input
              type="file"
              accept={ACCEPT}
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void ingest(f);
                e.target.value = "";
              }}
            />
            <UploadCloud className={clsx("mb-3 size-8", over ? "text-accent" : "text-faint")} aria-hidden />
            <p className="text-sm font-medium">
              {busy ? "Reading file…" : s.raw.length ? "Drop a different file to replace this one" : `Drop your ${meta.label.toLowerCase()} export here`}
            </p>
            <p className="mt-1 text-xs text-muted">CSV, TSV or Excel. The first row must be column headers. Nothing is written to the database until the final step.</p>
          </label>

          {s.fileName && !s.raw.length && (
            <p className="rounded-md border border-warning/30 bg-warning/10 px-3 py-2 text-xs text-warning">
              The file was too large to keep across a page refresh. Drop {s.fileName} again; your mapping and {fmt(Object.keys(s.edits).length)} edited rows are kept.
            </p>
          )}

          {s.raw.length > 0 && (
            <Card>
              <CardHeader
                title={
                  <span className="flex items-center gap-2">
                    <FileSpreadsheet className="size-4 text-accent" /> {s.fileName}
                  </span>
                }
                description={`${fmt(s.raw.length)} rows, ${s.headers.length} columns`}
                actions={
                  s.sheets.length > 1 && (
                    <Select
                      aria-label="Sheet"
                      value={s.sheet ?? ""}
                      onChange={(v) => {
                        if (fileRef.current) void ingest(fileRef.current, v);
                        else toast({ title: "Re-select the file to switch sheets", description: "The browser does not keep the file after a refresh.", tone: "warning" });
                      }}
                      options={s.sheets.map((x) => ({ value: x, label: x }))}
                      className="w-48"
                    />
                  )
                }
              />
              <RawPreview headers={s.headers} rows={s.raw.slice(0, 6)} />
            </Card>
          )}
        </div>

        <Card className="h-fit">
          <CardHeader title="Expected columns" description="Any header names work; you map them next." />
          <CardBody className="space-y-3">
            <ul className="max-h-[420px] space-y-1 overflow-auto text-xs">
              {meta.fields.map((f) => (
                <li key={f.key} className="flex items-baseline justify-between gap-2" title={f.description}>
                  <span className={clsx("truncate", f.required ? "font-medium text-fg" : "text-muted")}>
                    {f.label}
                    {f.required && <span className="text-danger"> *</span>}
                  </span>
                  <span className="shrink-0 text-faint">{f.type}</span>
                </li>
              ))}
            </ul>
            <Button size="sm" className="w-full" icon={<Download />} onClick={templateCsv}>
              Download template CSV
            </Button>
          </CardBody>
        </Card>
      </div>
      <StepFooter
        onNext={() => s.setStep(1)}
        nextLabel="Map columns"
        blocked={s.raw.length ? null : "Upload a file to continue"}
      />
    </>
  );
}
