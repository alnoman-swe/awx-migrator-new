# awx-migrator

Internal tool that bulk-imports a shop's legacy data (CSV / XLSX exports from other shop software) into the
Autoworx Postgres database. It maps columns (heuristics, saved templates, optional Claude suggestions),
validates every cell, lets you fix rows inline, dry-runs against the real database, commits in journaled
batches, and can roll any run back.

It is a Next.js 16 app (web UI + JSON API) plus a CLI (`scripts/migrate.ts`) that share the same engine.

## Safety model

- **One target database**: `DATABASE_URL`. The header shows the host/database and a green `Local` badge,
  or a red `PRODUCTION?` badge for anything that is not localhost. Read it before every commit.
- **Company scoped**: every read and write is filtered by the selected company id.
- **Dry run**: runs the real importer inside a transaction and rolls it back. Row counts are unchanged
  (verified table by table). You see the exact database errors without writing anything.
- **Journaled commits**: rows are written in batches (default 200, invoice line items of one invoice are
  never split) inside their own transaction. Every created row and every update (with its `before`
  snapshot) is recorded in `.migrator-data/runs/<runId>.json`. A failing row is excluded and the batch
  retried (`skip-bad-rows`), or the run halts (`stop`).
- **Rollback**: restores updated rows, then deletes created rows, all in one transaction. It **refuses**
  (and changes nothing) if any row the run did not create still points at a row it did create, e.g. an
  invoice created later in the platform for an imported client. Without that check Postgres cascades
  would silently delete that later data. Roll back newest runs first.
- **Validation everywhere**: the same validator runs in the browser on every edit, in the CLI, and on the
  server before writing. DB column limits are enforced up front (invoice money `Decimal(8,2)` max
  999,999.99, material qty `Decimal(10,2)`, labor hours `Decimal(13,3)`).
- **Auth**: HTTP basic auth on every route (`admin` / `MIGRATOR_PASSWORD`). Without the variable the app
  answers 503.
- **AI never writes**: Claude only proposes mappings/fixes from a fixed menu; results are validated and
  shown for you to accept. AI is off unless `ANTHROPIC_API_KEY` is set.

## Setup

```sh
npm install
npm run schema:sync        # schema from GitHub PLATFORM_REPO @ PLATFORM_BRANCH (default main) + generate; also runs before `npm run dev`
cp .env.example .env       # or create .env, see below
npm run testdb:up          # optional: throwaway Docker Postgres on :55432 with company 1 seeded
npm run dev                # http://localhost:3100  (user: admin, password: MIGRATOR_PASSWORD)
```

`.env`:

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Target Postgres. Local test DB: `postgresql://postgres:postgres@localhost:55432/awx_migrate` |
| `MIGRATOR_PASSWORD` | Basic-auth password for user `admin` (required) |
| `ANTHROPIC_API_KEY` | Optional; enables "Map with Claude" and "Fix with Claude" |
| `MIGRATOR_DATA_DIR` | Optional; where runs / id maps / templates live (default `.migrator-data/`) |

`scripts/testdb.sh` recreates the `awx-migrate-db` container from scratch (company 1 "Test Shop", sales
column "New Leads", shop column "In Progress"). `npm run db:counts` prints row counts of every non-empty
table, handy to check a dry run or rollback left the DB unchanged.

Checks: `npm run typecheck`, `npm test` (needs the test DB; tests write inside transactions that roll
back), `npx next build`.

## Migration order and columns

Import in this order; later entities resolve references (legacy ids) created by earlier ones. Header names
in your file do not matter, you map them. Sample messy exports live in `samples/` (`npm run samples`
regenerates them).

For a clean migration, have each company fill its own copy of the standard workbook (Bulk import page → Download template;
file `public/templates/migration-template.xlsx`)
(one tab per entity, in import order, with headers that auto-map 1:1, dropdowns and an Instructions tab;
`public/templates/migration-template-example.xlsx` shows it filled in). Upload the whole file on the Bulk import
page. `npm run template` regenerates both from the field definitions (needs `pip install openpyxl`) and
checks the example through the real bulk planner; with `DATABASE_URL` set to the local test DB
(`DATABASE_URL=postgresql://postgres:postgres@localhost:55432/awx_migrate npm run template`) it also imports the example into
that DB and rolls it back, proving every column is accepted by the schema. `TEMPLATE_DB=1 npm run template` does the same against
the (test) `DATABASE_URL` in `.env`; `TEMPLATE_COMPANY=<id>` picks the company (default: lowest id). Re-run it after changing `src/lib/entities/fields/`.

1. **Vendors** – `companyName` (required), contact `name`, `email`, `phone`, address fields, `notes`.
   Duplicate: same company name (case/space-insensitive).
2. **Clients** – `legacyId` (customer #, used later by vehicles/invoices/leads), `firstName`/`lastName`
   (a single "Customer Name" column is split automatically, "Last, First" included), `email`, `mobile`
   (stored as digits), address, `customerCompany` (used as first name when there is no person name),
   `isFleet` (creates the Fleet record), `source`, `tag`, `notes`, `createdAt`.
   Duplicate: same email, or same phone (last 10 digits).
3. **Vehicles** – `legacyId`, owner via `clientRef` (client legacy id) or client email/phone/name,
   `year`/`make`/`model` (a single "2015 Honda Civic" column is split automatically), `submodel`, `vin`,
   `license`, `color` (created if missing), `engineSize`, `transmission`, `notes`.
   Duplicate: same VIN, else same client + year + make + model.
4. **Leads** – `clientName` (required), `clientEmail`, `clientPhone`, `vehicleInfo`, `services`,
   `source`, `comments`, `column` (sales pipeline column; unknown titles go to the first column and the
   row says so), `tags` (comma separated), `createdAt`. A matching client is linked, otherwise created.
5. **Services** – catalog: `name` (required), `description`, `category`, `canned`.
6. **Labor** – catalog: `name` (required), `hours`, `charge` (rate), `discount`, `category`, `tags`,
   `cannedLabor`.
7. **Materials** – catalog: `name` (required), `vendor` (created if missing), `quantity`, `cost`, `sell`,
   `category`, `tags`. Catalog duplicates are matched by name.
8. **Invoices & estimates** – one row per line item; rows with the same `legacyId` (invoice/RO number)
   form one invoice and header fields come from its first row. `type` (Invoice / Estimate / Quote …),
   client (`clientRef` or email/phone/name), vehicle (`vehicleRef` or `vin`), `status`, `column`, `date`,
   `dueDate`, money (`subtotal`, `discount`, `taxRate` or `taxAmount`, `grandTotal`, `deposit`, `paid`;
   anything missing is computed from the lines), notes/terms/policy. Line: `serviceName`/`serviceRef`,
   `laborName`, `laborHours`, `laborRate`, `materialName`, `materialQty`, `materialCost`, `materialSell`,
   `materialVendor`, `itemDiscount`. Rows of the same service on one invoice become one line item (one
   labor + its parts). An all-digit invoice number becomes the invoice id when free; otherwise a
   10-digit id is generated and the legacy number is noted in internal notes. Money like `$1,234.50` is
   parsed; totals over 999,999.99 are rejected.
9. **Payments** – `invoiceRef` (required, legacy invoice number), `amount` (required, > 0), `date`,
   `type` (card/visa/check/cash/zelle…), `cardLast4` (only 4 digits kept), `checkNumber`, `tip`,
   `notes`, `legacyId`. Paying an estimate converts it to an invoice like the platform does.

**Paid vs. payments (no double counting)**: an invoice's `paid` column is only a summary. As soon as a
payment record is imported for that invoice, its total paid becomes the sum of its payment records
(replacing the summary, never added to it), and `due = grandTotal − deposit − totalPaid`. Re-importing
invoices with `update` will not overwrite a payment-derived total. So it is safe to import both.

Duplicate strategy per run: `skip` (default; matched rows are left alone but linked in the id map),
`update` (fills mapped non-empty fields; old values journaled), `create` (always insert).

## CLI and automation

```sh
# validate only (no DB writes)
npm run migrate -- --entity clients --company 1 --file samples/clients.csv
# dry run against the DB
npm run migrate -- --entity clients --company 1 --file samples/clients.csv --dry-run
# commit
npm run migrate -- --entity clients --company 1 --file samples/clients.csv --yes \
  [--strategy skip|update|create] [--policy skip-bad-rows|stop] [--batch 200] \
  [--template "Shopmonkey clients" | --mapping mapping.json]
# undo a run
npm run migrate -- --rollback <runId>
```

Without `--template`/`--mapping` the CLI auto-maps and prints the mapping. Row numbers are spreadsheet
lines (header = line 1). The exit code is non-zero on fatal errors or a failed run.

Recipe for a repeatable migration of one shop:

1. Do the first pass in the UI, and save each entity's mapping as a template.
2. Script the rest, stopping at the first fatal error:

```sh
set -e
for e in vendors clients vehicles leads services labor materials invoices payments; do
  npm run migrate -- --entity $e --company 42 --file export/$e.csv --template "Acme $e" --dry-run
done
for e in vendors clients vehicles leads services labor materials invoices payments; do
  npm run migrate -- --entity $e --company 42 --file export/$e.csv --template "Acme $e" --yes
done
```

The API is the same engine: `POST /api/dry-run` and `POST /api/commit` stream NDJSON progress; bodies up
to 200 MB are accepted (`experimental.proxyClientMaxBodySize` in `next.config.ts`, verified with a 12 MB /
20,000-row clients body).

## Rollback

Open the run (Run history → run) and press **Roll back**, or `npm run migrate -- --rollback <runId>`, or
`POST /api/runs/<runId>/rollback`. Roll back newest runs first (payments before invoices before clients…).
If rollback is blocked it lists the records that depend on the run; nothing changes until they are
removed or the newer runs are rolled back. Id-map entries the run added are removed too, so a re-import
starts clean.

## AI features (optional)

Set `ANTHROPIC_API_KEY` to enable:

- **Map with Claude** (mapping step): suggests the column for each field and a transform, from the
  headers and up to 8 sample rows.
- **Fix with Claude** (review step): proposes corrected values for up to 50 erroring rows; you accept
  or reject each fix.

Without a key both endpoints answer `503 AI disabled: set ANTHROPIC_API_KEY` and the UI says so.
Sample data is sent to Anthropic only when you click those buttons.

## Troubleshooting

- **401 everywhere** – log in as `admin` with `MIGRATOR_PASSWORD`. **503 "Set MIGRATOR_PASSWORD"** – the
  variable is missing.
- **"No client found for legacyId=…"** – import clients first (in the same company), or map an email /
  phone / name instead of the legacy id.
- **"Shop column … not found"** – the invoice `column` must match an existing shop column title.
- **Rollback blocked** – newer runs or records created in the platform depend on this run. Roll those back
  / delete them first.
- **"Another … import is already running"** – one commit per entity and company at a time.
- **Transaction timed out** – lower `--batch`.
- **Schema drift** – the dashboard compares the local schema hash with the platform repo's main on GitHub; rerun
  `npm run schema:sync`.
- Large files: big client/lead files spend most of their time on duplicate lookups (email/phone scans
  per row); 20,000 new clients commit in about 3 minutes against the local DB, a dry run in ~30 s.
