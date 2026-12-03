import Papa from "papaparse";
import type { RawRow } from "./types";

export interface ParsedFile {
  headers: string[];
  rows: RawRow[];
  sheetNames?: string[];
}

export function dedupeHeaders(raw: unknown[]): string[] {
  const counts = new Map<string, number>();
  return raw.map((h, i) => {
    const base = String(h ?? "").trim() || `Column ${i + 1}`;
    const n = (counts.get(base.toLowerCase()) ?? 0) + 1;
    counts.set(base.toLowerCase(), n);
    return n === 1 ? base : `${base} (${n})`;
  });
}

export function tableToRows(table: unknown[][]): ParsedFile {
  const start = table.findIndex((r) => r.some((c) => String(c ?? "").trim()));
  if (start < 0) return { headers: [], rows: [] };
  const headers = dedupeHeaders(table[start]);
  const rows: RawRow[] = [];
  for (const r of table.slice(start + 1)) {
    if (!r.some((c) => String(c ?? "").trim())) continue;
    const row: RawRow = {};
    headers.forEach((h, i) => (row[h] = String(r[i] ?? "").trim()));
    rows.push(row);
  }
  return { headers, rows };
}

export function parseCsvText(text: string, delimiter?: string): ParsedFile {
  const res = Papa.parse<string[]>(text.replace(/^﻿/, ""), { header: false, skipEmptyLines: "greedy", delimiter });
  const fatal = res.errors.find((e) => e.type === "Quotes" && e.code === "MissingQuotes");
  if (fatal) throw new Error(`CSV parse error on row ${(fatal.row ?? 0) + 1}: ${fatal.message}`);
  return tableToRows(res.data);
}

/** Every non-empty sheet of a workbook (XLSX/XLS) as headers + rows. */
export async function readWorkbook(data: ArrayBuffer): Promise<{ name: string; headers: string[]; rows: RawRow[] }[]> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(data, { type: "array", cellDates: true });
  return wb.SheetNames.map((name) => {
    const table = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: false, defval: "", dateNF: "yyyy-mm-dd", blankrows: false });
    return { name, ...tableToRows(table) };
  }).filter((t) => t.rows.length > 0);
}

export async function parseFile(file: File, sheet?: string): Promise<ParsedFile> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "xlsx" || ext === "xls" || ext === "xlsm") {
    const XLSX = await import("xlsx");
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    const name = sheet && wb.SheetNames.includes(sheet) ? sheet : wb.SheetNames[0];
    if (!name) throw new Error("Workbook has no sheets");
    const table = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], {
      header: 1,
      raw: false,
      defval: "",
      dateNF: "yyyy-mm-dd",
      blankrows: false,
    });
    return { ...tableToRows(table), sheetNames: wb.SheetNames };
  }
  if (ext === "csv" || ext === "tsv" || ext === "txt" || file.type.startsWith("text/")) {
    return parseCsvText(await file.text(), ext === "tsv" ? "\t" : undefined);
  }
  throw new Error(`Unsupported file type ".${ext}". Use CSV, TSV, TXT, XLSX or XLS.`);
}

export function toCsv(rows: Record<string, unknown>[]): string {
  const fields: string[] = [];
  const seen = new Set<string>();
  for (const r of rows)
    for (const k of Object.keys(r))
      if (!seen.has(k)) {
        seen.add(k);
        fields.push(k);
      }
  const data = rows.map((r) => fields.map((f) => (r[f] === null || r[f] === undefined ? "" : String(r[f]))));
  return Papa.unparse({ fields, data }, { escapeFormulae: true });
}
