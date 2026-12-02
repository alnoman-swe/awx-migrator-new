import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { autoMap } from "@/lib/automap";
import { db } from "@/lib/db";
import { ENTITIES } from "@/lib/entities";
import { entitySchema, mappingSchema, policySchema, strategySchema } from "@/lib/engine/http";
import { rollbackRun } from "@/lib/engine/rollback";
import { runImport } from "@/lib/engine/run";
import { getTemplate } from "@/lib/engine/store";
import { applyMappings } from "@/lib/transform";
import type { CellError, ColumnMapping, RawRow, RowResult } from "@/lib/types";
import { validateRows } from "@/lib/validate";

const USAGE = `Usage: npm run migrate -- --entity <key> --company <id> --file <data.csv|xlsx>
  [--template <name> | --mapping <mapping.json>] [--strategy skip|update|create]
  [--policy skip-bad-rows|stop] [--dry-run] [--yes] [--batch <n>]
       npm run migrate -- --rollback <runId>`;

async function readRows(file: string): Promise<RawRow[]> {
  const buf = await readFile(file);
  if (/\.(xlsx|xls|ods)$/i.test(file)) {
    const wb = XLSX.read(buf, { type: "buffer", cellDates: false });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "", raw: false });
    return rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.trim(), String(v ?? "")])));
  }
  const parsed = Papa.parse<RawRow>(buf.toString("utf8").replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  if (parsed.errors.length) console.warn(`CSV warnings: ${parsed.errors.slice(0, 5).map((e) => e.message).join("; ")}`);
  return parsed.data;
}

function table(items: { row: number; field?: string; message?: string }[], limit = 40) {
  for (const e of items.slice(0, limit)) {
    console.log(`  row ${String(e.row + 2).padStart(6)}  ${(e.field ?? "").padEnd(22)} ${e.message ?? ""}`);
  }
  if (items.length > limit) console.log(`  ... and ${items.length - limit} more`);
}

async function main() {
  const { values: a } = parseArgs({
    options: {
      entity: { type: "string" },
      company: { type: "string" },
      file: { type: "string" },
      template: { type: "string" },
      mapping: { type: "string" },
      strategy: { type: "string", default: "skip" },
      policy: { type: "string", default: "skip-bad-rows" },
      batch: { type: "string", default: "200" },
      "dry-run": { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
      rollback: { type: "string" },
    },
  });
  if (a.rollback) {
    const r = await rollbackRun(a.rollback);
    console.log(JSON.stringify(r, null, 1));
    if (!r.ok) process.exitCode = 1;
    return;
  }
  if (!a.entity || !a.company || !a.file) throw new Error(USAGE);
  const entity = entitySchema.parse(a.entity);
  const strategy = strategySchema.parse(a.strategy);
  const policy = policySchema.parse(a.policy);
  const companyId = Number(a.company);
  const def = ENTITIES[entity];

  const raw = await readRows(a.file);
  if (!raw.length) throw new Error("File has no data rows");
  let mappings: ColumnMapping[];
  if (a.template) {
    const t = await getTemplate(entity, a.template);
    if (!t) throw new Error(`Template "${a.template}" not found for ${entity}`);
    mappings = t.mappings;
  } else if (a.mapping) {
    mappings = mappingSchema.array().parse(JSON.parse(await readFile(a.mapping, "utf8")));
  } else {
    mappings = autoMap(Object.keys(raw[0]), def.fields, raw.slice(0, 20));
    console.log("Auto-mapped columns:");
    for (const m of mappings) console.log(`  ${m.field.padEnd(22)} <- ${m.sources?.join(" + ") ?? m.source ?? "(unmapped)"} [${m.transform}]`);
  }

  const rows = applyMappings(raw, mappings, def.fields);
  const { importBatch: _i, validateRow, ...meta } = def;
  const issues: CellError[] = validateRows(meta, rows, validateRow);
  const errors = issues.filter((e) => e.severity === "error");
  console.log(`\n${rows.length} rows, ${errors.length} errors, ${issues.length - errors.length} warnings (row numbers = spreadsheet lines)`);
  table(errors);

  if (!a["dry-run"] && !a.yes) {
    console.log("\nNot committing. Re-run with --dry-run to test against the DB, or --yes to commit.");
    return;
  }
  const dryRun = a["dry-run"];
  console.log(`\n${dryRun ? "Dry run" : "Committing"} ${entity} into company ${companyId} (strategy=${strategy}, policy=${policy})`);
  const failed: RowResult[] = [];
  const summary = await runImport({
    entity,
    companyId,
    strategy,
    policy,
    rows,
    dryRun,
    fileName: path.basename(a.file),
    batchSize: Math.max(1, Number(a.batch) || 200),
    onEvent: (e) => {
      if (e.type === "progress") process.stdout.write(`\r  ${e.done}/${e.total}`);
      if (e.type === "rows") failed.push(...e.results.filter((r) => r.status === "error"));
      if (e.type === "fatal") console.error(`\nFATAL: ${e.message}`);
    },
  });
  console.log(`\n\nResult: ${JSON.stringify(summary.counts)} status=${summary.status}`);
  if (failed.length) {
    console.log("Row errors:");
    table(failed.map((r) => ({ row: r.index, field: r.field, message: r.message })));
  }
  if (summary.runId) console.log(`Run id: ${summary.runId}  (undo: npm run migrate -- --rollback ${summary.runId})`);
  if (summary.fatal || summary.status === "failed") process.exitCode = 1;
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
