import type { Prisma } from "@prisma/client";

export type EntityKey =
  | "vendors"
  | "clients"
  | "vehicles"
  | "leads"
  | "services"
  | "labor"
  | "materials"
  | "invoices"
  | "payments";

export type FieldType =
  | "string"
  | "text"
  | "int"
  | "decimal"
  | "boolean"
  | "date"
  | "email"
  | "phone"
  | "enum";

export interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  description: string;
  required?: boolean;
  max?: number;
  enumValues?: string[];
  /** Max absolute value for decimals, e.g. Decimal(8,2) => 999999.99 */
  maxValue?: number;
  /** Header names commonly used by other shop systems; drives heuristic auto-map. */
  aliases?: string[];
  example?: string;
}

export type TransformId =
  | "none"
  | "trim"
  | "upper"
  | "lower"
  | "title"
  | "phone"
  | "email"
  | "number"
  | "int"
  | "bool"
  | "date"
  | "first_name"
  | "last_name"
  | "vehicle_year"
  | "vehicle_make"
  | "vehicle_model"
  | "concat"
  | "constant";

export interface ColumnMapping {
  field: string;
  /** Source header; null = unmapped. For "concat" use `sources`. */
  source: string | null;
  sources?: string[];
  transform: TransformId;
  /** Used by "constant", and as default when the source cell is empty. */
  constant?: string;
}

export type RawRow = Record<string, string>;
/** Values after transform, keyed by FieldDef.key. Empty => null. */
export type MappedRow = Record<string, string | number | boolean | null>;

export interface IndexedRow {
  /** 0-based index into the uploaded file; stable id for edits and errors. */
  index: number;
  data: MappedRow;
}

export interface CellError {
  row: number;
  field: string;
  message: string;
  severity: "error" | "warning";
}

export type DuplicateStrategy = "skip" | "update" | "create";
export type ErrorPolicy = "skip-bad-rows" | "stop";

export interface RowResult {
  index: number;
  status: "created" | "updated" | "skipped" | "error";
  id?: string | number;
  message?: string;
  field?: string;
}

/** Thrown by importers for a single bad row; the engine excludes it and retries the batch. */
export class RowError extends Error {
  constructor(
    public index: number,
    message: string,
    public field?: string,
  ) {
    super(message);
  }
}

export interface JournalEntry {
  model: string;
  id: string | number;
  op: "create" | "update";
  before?: Record<string, unknown>;
}

export interface ImportContext {
  tx: Prisma.TransactionClient;
  companyId: number;
  strategy: DuplicateStrategy;
  /** legacy id (as written in the source file) -> new DB id, per entity, per company. */
  idMap: {
    get(entity: EntityKey, legacyId: string): string | number | undefined;
    set(entity: EntityKey, legacyId: string, id: string | number): void;
  };
  /** Every DB write MUST be recorded here so the run can be rolled back. */
  journal: {
    created(model: string, id: string | number): void;
    updated(model: string, id: string | number, before: Record<string, unknown>): void;
  };
  /** Per-batch memo for find-or-create lookups (categories, tags, ...). */
  cache: Map<string, unknown>;
}

export interface EntityDef {
  key: EntityKey;
  label: string;
  description: string;
  fields: FieldDef[];
  dependsOn: EntityKey[];
  /** Field that holds this row's legacy id; stored in the id map. */
  legacyKey?: string;
  /** Rows sharing this field value form one record (invoice line items). Batches never split a group. */
  groupBy?: string;
  /** Human text describing how duplicates are detected. */
  matchHint: string;
  /** Optional cross-field checks; runs after per-field validation (browser + server). */
  validateRow?(row: MappedRow): Omit<CellError, "row">[];
  /** Writes rows inside ctx.tx. Throw RowError for a bad row. */
  importBatch(ctx: ImportContext, rows: IndexedRow[]): Promise<RowResult[]>;
}

/** Serializable view of EntityDef for the browser. */
export type EntityMeta = Omit<EntityDef, "importBatch" | "validateRow">;

export interface RunRecord {
  id: string;
  entity: EntityKey;
  companyId: number;
  fileName: string;
  startedAt: string;
  finishedAt?: string;
  status: "running" | "completed" | "failed" | "rolled-back";
  strategy: DuplicateStrategy;
  counts: { created: number; updated: number; skipped: number; error: number };
  errors: RowResult[];
  journal: JournalEntry[];
}

export interface MappingTemplate {
  name: string;
  entity: EntityKey;
  mappings: ColumnMapping[];
  updatedAt: string;
}

/** NDJSON events streamed by /api/dry-run and /api/commit. */
export type ProgressEvent =
  | { type: "progress"; done: number; total: number }
  | { type: "rows"; results: RowResult[] }
  | { type: "done"; runId?: string; counts: RunRecord["counts"] }
  | { type: "fatal"; message: string };
