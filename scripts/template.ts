/**
 * Helper for scripts/make-template.py.
 *   tsx scripts/template.ts fields          -> entity field definitions as JSON (the template's source of truth)
 *   tsx scripts/template.ts check <file>    -> runs the real bulk planner + validation on a workbook; exits 1 on any problem
 */
import { readFileSync } from "node:fs";
import * as XLSX from "xlsx";
import { tableToRows } from "../src/lib/csv";
import { planTabs } from "../src/lib/bulk/plan";
import { ENTITY_META, ROW_VALIDATORS } from "../src/lib/entities/meta";
import { applyMappings } from "../src/lib/transform";
import { validateRows } from "../src/lib/validate";

const [cmd, file] = process.argv.slice(2);

if (cmd === "fields") {
  console.log(JSON.stringify(ENTITY_META));
} else if (cmd === "check" && file) {
  // Same read options as readWorkbook() in src/lib/csv.ts.
  const wb = XLSX.read(readFileSync(file), { type: "buffer", cellDates: true });
  const tabs = wb.SheetNames.map((name) => {
    const table = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, defval: "", dateNF: "yyyy-mm-dd", blankrows: false });
    return { name, ...tableToRows(table) };
  }).filter((t) => t.rows.length > 0);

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
} else {
  console.error("usage: tsx scripts/template.ts fields | check <file.xlsx>");
  process.exit(2);
}
