# awx-migrator build spec

Internal Next.js 16 app that bulk-imports legacy shop data (CSV/XLSX) into the Autoworx Postgres DB
(schema: `prisma/schema.prisma`, fetched from the platform repo's `main` on GitHub by `npm run schema:sync`; never edit it).
The contract is `src/lib/types.ts` — code against it; change it only if truly required and say so.

## Hard rules
- Max ~250 lines per file. Split instead. No needless comments.
- Every DB write goes through `ctx.tx` and is recorded with `ctx.journal` (rollback depends on it).
- Every record is scoped to `ctx.companyId`. Never read/write another company's rows.
- Never execute AI output as code. Claude only picks from `TransformId`s, field keys, and cell values;
  everything it returns is validated with zod before use and shown to the user before it is applied.
- Respect DB column limits: Invoice money fields are `Decimal(8,2)` (max 999999.99); `Material.quantity`
  `Decimal(10,2)`; `Labor.hours` `Decimal(13,3)`. Put these in `FieldDef.maxValue` so validation catches them.
- Imports: `@/lib/...` alias. Prisma client: `import { db } from "@/lib/db"`. zod v4 (`import { z } from "zod"`).
- Local test DB: `postgresql://postgres:postgres@localhost:55432/awx_migrate` (Docker container
  `awx-migrate-db`, company id 1, sales column "New Leads", shop column "In Progress"). `.env` points to it.
  NEVER connect to any other database.

## Pipeline
1. Browser parses file (papaparse / xlsx) -> `RawRow[]`.
2. Mapping (`ColumnMapping[]`): heuristic auto-map (aliases + fuzzy), optional Claude auto-map, saved templates.
3. `applyMappings(rows, mappings, fields)` -> `IndexedRow[]` (pure, shared browser/server/CLI).
4. `validateRows(entity, rows)` -> `CellError[]` (pure: field type/required/max/enum/maxValue + `validateRow`
   + duplicate legacy keys in file). Runs in browser live on every edit, and again on the server before writes.
5. Dry run: engine runs the real importer inside a transaction then rolls back -> exact DB-level errors per row.
6. Commit: batches (default 200 rows, never splitting a `groupBy` group) each in its own interactive
   transaction (timeout 120s). On `RowError`, or any DB error (re-run the batch row-by-row to pinpoint the
   row), the batch is rolled back; with `skip-bad-rows` the bad row is excluded and the batch retried, with
   `stop` the run halts. Journal + id-map entries are buffered and persisted ONLY after a batch commits.
7. Run record saved to `.migrator-data/runs/<id>.json`. Rollback deletes created rows in reverse order and
   restores `before` snapshots of updated rows, in one transaction, then marks the run `rolled-back`.

## Storage (`.migrator-data/`, local JSON files, atomic write via temp file + rename)
- `runs/<runId>.json` RunRecord
- `idmap/<companyId>.json` `{ [entity]: { [legacyId]: newId } }`
- `templates/<entity>/<name>.json` MappingTemplate

## Entities (dependency order)
vendors, clients -> vehicles, leads -> services, labor, materials -> invoices (+estimates) -> payments.
Lookups by name are find-or-create within the company and journaled: Category, Tag (correct TagType),
Source, VehicleColor, Status, Column (leads: type "sales"; default lowest `order`).
Reference fields (e.g. vehicle `clientRef`) resolve: id map (legacy id) -> existing DB match (email, then
phone, then exact name) -> RowError with a clear message.
Duplicates: clients by email/phone, vehicles by VIN (else client+year+make+model), vendors by companyName,
services/labor/materials by name (catalog only: invoiceId null), invoices by legacy number (id map),
leads by email/phone+createdAt. `skip` = report skipped with the matched id (and still store id map),
`update` = snapshot `before`, then update only mapped non-null fields, `create` = always insert.
Invoices: one row per line item, grouped by `invoiceNumber`. Header fields come from the group's first row.
Invoice id: if legacy number is all digits and unused, use it as the id, else 10-digit random numeric
(platform format). type Invoice|Estimate. Line item -> InvoiceItem(service, labor, materials[]).
If totals are not provided, compute subtotal/grandTotal from items; `due = grandTotal - paid`.

## API (route handlers under src/app/api, JSON in/out, zod-validated bodies)
- GET  /api/meta -> { entities: EntityMeta[], companies: {id,name}[], schemaHash, platformSchemaHash|null }
- POST /api/validate { entity, rows: IndexedRow[] } -> { errors: CellError[] }
- POST /api/dry-run { entity, companyId, strategy, rows } -> NDJSON ProgressEvent stream
- POST /api/commit { entity, companyId, strategy, policy, fileName, rows } -> NDJSON ProgressEvent stream
- GET  /api/runs, GET /api/runs/[id], POST /api/runs/[id]/rollback
- GET/POST/DELETE /api/templates?entity=
- POST /api/ai/map { entity, headers, sample: RawRow[] (<=8) } -> { mappings: ColumnMapping[], notes: string[] }
- POST /api/ai/fix { entity, rows: {index,data,errors}[] (<=50) } -> { fixes: {index, field, value, reason}[] }
Auth: `src/proxy.ts` (Next 16 name for middleware) enforces HTTP basic auth with `MIGRATOR_PASSWORD`
on every route; if unset, respond 503 "Set MIGRATOR_PASSWORD".

## File ownership (one owner per file)
- types/contract: `src/lib/types.ts`, `src/lib/db.ts` (exists)
- transforms/validation (pure): `src/lib/transform.ts`, `src/lib/validate.ts`, `src/lib/automap.ts`, tests `*.test.ts`
- engine: `src/lib/engine/*` (batching, run, dry-run, journal, idmap, rollback, store), `src/app/api/{validate,dry-run,commit,runs,templates,meta}/**`, `src/proxy.ts`, `scripts/migrate.ts` (CLI)
- entities: `src/lib/entities/*` (one file per entity + `lookups.ts`, `resolve.ts`, `index.ts` registry `ENTITIES: Record<EntityKey, EntityDef>`, `fields/*.ts` field defs importable by the browser WITHOUT prisma: put FieldDef arrays in `src/lib/entities/fields/<entity>.ts` and `src/lib/entities/meta.ts` exporting `ENTITY_META: EntityMeta[]` + `validators` (validateRow fns) with no prisma import)
- AI: `src/lib/ai/*`, `src/app/api/ai/**`
- UI: `src/app/**` pages/layout/globals.css, `src/components/**`, `src/store/**`, `tailwind.config.ts`
