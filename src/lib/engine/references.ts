import { Prisma } from "@prisma/client";
import type { JournalEntry } from "@/lib/types";

interface ForeignKey {
  tbl: string;
  col: string;
  coltype: string;
  target: string;
  pk: string[] | null;
  uniq: boolean;
}

type Raw = { $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T> };

const FK_SQL = `
SELECT src.relname AS tbl, a.attname AS col, format_type(a.atttypid, a.atttypmod) AS coltype, dst.relname AS target,
  (SELECT array_agg(pa.attname::text) FROM pg_index i JOIN pg_attribute pa ON pa.attrelid = i.indrelid AND pa.attnum = ANY(i.indkey)
     WHERE i.indrelid = c.conrelid AND i.indisprimary) AS pk,
  EXISTS (SELECT 1 FROM pg_index u WHERE u.indrelid = c.conrelid AND u.indisunique AND u.indnatts = 1 AND u.indkey[0] = c.conkey[1]) AS uniq
FROM pg_constraint c
JOIN pg_class src ON src.oid = c.conrelid
JOIN pg_class dst ON dst.oid = c.confrelid
JOIN pg_namespace n ON n.oid = src.relnamespace AND n.nspname = current_schema()
JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
WHERE c.contype = 'f' AND array_length(c.conkey, 1) = 1`;

const tableOf = (model: string) => Prisma.dmmf.datamodel.models.find((m) => m.name === model)?.dbName ?? model;
const q = (id: string) => `"${id.replace(/"/g, '""')}"`;
const CHUNK = 5000;

/**
 * Rows outside this run that still point at rows the run created. Deleting those would cascade-delete
 * or null them, so rollback must refuse. 1:1 sub-records (unique FK) and pure join tables (composite PK)
 * are treated as part of their parent.
 */
export async function foreignReferences(tx: Raw, journal: JournalEntry[]): Promise<string[]> {
  const created = new Map<string, Set<string>>();
  for (const e of journal) {
    if (e.op !== "create") continue;
    const t = tableOf(e.model);
    if (!created.has(t)) created.set(t, new Set());
    created.get(t)!.add(String(e.id));
  }
  if (!created.size) return [];
  const fks = await tx.$queryRawUnsafe<ForeignKey[]>(FK_SQL);
  const problems: string[] = [];
  for (const fk of fks) {
    const ids = created.get(fk.target);
    if (!ids || fk.uniq || !fk.pk || fk.pk.length !== 1) continue;
    const own = created.get(fk.tbl) ?? new Set<string>();
    const list = [...ids];
    for (let i = 0; i < list.length; i += CHUNK) {
      const rows = await tx.$queryRawUnsafe<{ id: string; ref: string }[]>(
        `SELECT ${q(fk.pk[0])}::text AS id, ${q(fk.col)}::text AS ref FROM ${q(fk.tbl)} WHERE ${q(fk.col)} = ANY($1::${fk.coltype}[])`,
        list.slice(i, i + CHUNK),
      );
      const foreign = rows.filter((r) => !own.has(r.id));
      if (foreign.length) {
        const sample = foreign.slice(0, 3).map((r) => `${fk.tbl} ${r.id} -> ${fk.target} ${r.ref}`);
        problems.push(`${foreign.length} ${fk.tbl} row(s) not created by this run reference it (${sample.join(", ")})`);
        break;
      }
    }
  }
  return problems;
}
