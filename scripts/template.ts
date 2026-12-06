/**
 * Helper for scripts/make-template.py.
 *   tsx scripts/template.ts fields          -> entity field definitions as JSON (the template's source of truth)
 *   tsx scripts/template.ts check <file>    -> runs the real bulk planner + validation on a workbook; exits 1 on any problem
 *   tsx scripts/template.ts db <file>       -> imports it into a LOCAL test DB and rolls back; exits 1 if the schema rejects a row
 */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as XLSX from "xlsx";
import { tableToRows } from "../src/lib/csv";
import { planTabs } from "../src/lib/bulk/plan";
import { ENTITY_META, ROW_VALIDATORS } from "../src/lib/entities/meta";
import { applyMappings } from "../src/lib/transform";
import { validateRows } from "../src/lib/validate";

const [cmd, file] = process.argv.slice(2);

function readTabs(path: string) {
  // Same read options as readWorkbook() in src/lib/csv.ts.
  const wb = XLSX.read(readFileSync(path), { type: "buffer", cellDates: true });
  return wb.SheetNames.map((name) => {
    const table = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, defval: "", dateNF: "yyyy-mm-dd", blankrows: false });
    return { name, ...tableToRows(table) };
  }).filter((t) => t.rows.length > 0);
}

/**
 * Proves the workbook is accepted by the real database schema: imports every tab in dependency order exactly as the
 * Bulk import page does (strategy skip), fails on any rejected row, then rolls every run back (newest first).
 * Writes for real, so it runs only against a localhost DATABASE_URL given on the command line (npm run testdb:up), or,
 * with TEMPLATE_DB=1, against the DATABASE_URL in .env (a remote TEST database; never point this at production).
 * TEMPLATE_COMPANY=<id> picks the company (default: the lowest id).
 */
async function dbCheck(path: string) {
  const remote = process.env.TEMPLATE_DB === "1";
  if (remote) await import("dotenv/config");
  let host = "";
  try { host = new URL(process.env.DATABASE_URL ?? "").hostname; } catch { /* not set */ }
  if (!host || (!remote && !["localhost", "127.0.0.1", "::1", "[::1]"].includes(host))) {
    console.log("db  skipped: set DATABASE_URL to a local test DB, or TEMPLATE_DB=1 to use the test DB in .env");
    return;
  }
  process.env.MIGRATOR_DATA_DIR ??= mkdtempSync(join(tmpdir(), "awx-template-"));
  const { db } = await import("../src/lib/db");
  const { runImport } = await import("../src/lib/engine/run");
  const { rollbackRun } = await import("../src/lib/engine/rollback");
  const { orderEntities } = await import("../src/components/shell/order");
  const tier = new Map(orderEntities(ENTITY_META).map((e) => [e.key, e.tier]));

  const want = Number(process.env.TEMPLATE_COMPANY) || undefined;
  const company = await db.company.findFirst({ where: want ? { id: want } : {}, select: { id: true, name: true }, orderBy: { id: "asc" } });
  if (!company) throw new Error(want ? `Company ${want} not found` : "The test DB has no company; run npm run testdb:up");
  console.log(`db  ${host} → company #${company.id} ${company.name}`);
  const steps = planTabs(readTabs(path)).filter((s) => s.entity).sort((a, b) => tier.get(a.entity!)! - tier.get(b.entity!)!);
  const runIds: string[] = [];
  const problems: string[] = [];
  try {
    for (const step of steps) {
      const meta = ENTITY_META.find((m) => m.key === step.entity)!;
      const res = await runImport({
        entity: meta.key, companyId: company.id, strategy: "skip", policy: "skip-bad-rows", dryRun: false,
        rows: applyMappings(step.rows, step.mappings, meta.fields), fileName: `template check › ${step.tab}`, batchSize: 200,
      });
      if (res.runId) runIds.push(res.runId);
      if (res.fatal) problems.push(`${step.tab}: ${res.fatal}`);
      for (const r of res.results.filter((r) => r.status === "error")) problems.push(`${step.tab} row ${r.index + 2}: ${r.message}`);
      console.log(`db  ${step.tab.padEnd(10)} -> ${JSON.stringify(res.counts)}`);
      if (res.fatal) break;
    }
  } finally {
    for (const id of runIds.reverse()) {
      const r = await rollbackRun(id);
      if (!r.ok) problems.push(`rollback ${id}: ${r.error}`);
    }
    await db.$disconnect();
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
  console.log("db  every row accepted by the database schema (rolled back)");
}

if (cmd === "fields") {
  console.log(JSON.stringify(ENTITY_META));
} else if (cmd === "check" && file) {
  const tabs = readTabs(file);
  const problems: string[] = [];
  for (const step of planTabs(tabs)) {
    const meta = ENTITY_META.find((m) => m.key === step.entity);
    if (!meta) {
      if (step.tab !== "Instructions") problems.push(`${step.tab}: not recognised as an entity (${step.note})`);
      continue;
    }
    if (meta.key !== step.tab.toLowerCase()) problems.push(`${step.tab}: classified as ${meta.key}`);
    // Every column must land on the field it was named after (its label, or one of its aliases).
    const name = (h: string) => h.replace(/ \*$/, "").toLowerCase();
    for (const h of step.headers) {
      const want = (meta.fields.find((f) => f.label.toLowerCase() === name(h)) ??
        meta.fields.find((f) => f.aliases?.some((a) => a.toLowerCase() === name(h))))?.key;
      const got = step.mappings.find((m) => m.source === h)?.field;
      if (want !== got) problems.push(`${step.tab}: column "${h}" mapped to ${got ?? "nothing"}, expected ${want}`);
    }
    const rows = applyMappings(step.rows, step.mappings, meta.fields);
    for (const e of validateRows(meta, rows, ROW_VALIDATORS[meta.key]))
      problems.push(`${step.tab} row ${e.row + 2} ${e.field}: ${e.severity} ${e.message}`);
    console.log(`ok  ${step.tab.padEnd(10)} -> ${meta.key} (${step.rows.length} rows)`);
  }
  if (problems.length) {
    console.error(problems.join("\n"));
    process.exit(1);
  }
} else if (cmd === "db" && file) {
  dbCheck(file).catch((e: unknown) => { console.error(e); process.exit(1); });
} else {
  console.error("usage: tsx scripts/template.ts fields | check <file.xlsx> | db <file.xlsx>");
  process.exit(2);
}
