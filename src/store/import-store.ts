"use client";

import { create } from "zustand";
import type {
  CellError,
  ColumnMapping,
  DuplicateStrategy,
  EntityKey,
  ErrorPolicy,
  IndexedRow,
  MappedRow,
  RawRow,
  RowResult,
  RunRecord,
} from "@/lib/types";
import { ENTITY_META, ROW_VALIDATORS } from "@/lib/entities/meta";
import { applyMappings } from "@/lib/transform";
import { validateRows } from "@/lib/validate";

export type Cell = MappedRow[string];
export type Counts = RunRecord["counts"];
export const STEPS = ["Upload", "Match columns", "Review", "Test run", "Import"] as const;

export interface DryRunState {
  results: RowResult[];
  counts: Counts;
  version: number;
  companyId: number;
}

export interface Session {
  entity: EntityKey;
  step: number;
  fileName: string | null;
  sheets: string[];
  sheet: string | null;
  headers: string[];
  raw: RawRow[];
  mappings: ColumnMapping[];
  aiFields: string[];
  aiNotes: string[];
  edits: Record<number, Record<string, Cell>>;
  excluded: number[];
  strategy: DuplicateStrategy;
  policy: ErrorPolicy;
  dryRun: DryRunState | null;
  commit: { runId?: string; counts: Counts } | null;
  version: number;
}

interface Derived {
  base: IndexedRow[];
  rows: IndexedRow[];
  errors: CellError[];
  focus: { row: number; field?: string } | null;
}

interface Actions {
  load(entity: EntityKey): void;
  reset(): void;
  patch(p: Partial<Session>): void;
  setStep(step: number): void;
  setFile(p: { fileName: string; sheets: string[]; sheet: string | null; headers: string[]; raw: RawRow[]; mappings: ColumnMapping[] }): void;
  setMappings(mappings: ColumnMapping[], ai?: { fields: string[]; notes: string[] }): void;
  buildRows(): void;
  editCells(changes: { row: number; field: string; value: Cell }[]): void;
  revertCell(row: number, field: string): void;
  setExcluded(indices: number[], excluded: boolean): void;
  revalidate(): void;
  setFocus(focus: Derived["focus"]): void;
}

export type ImportState = Session & Derived & Actions;

const key = (e: EntityKey) => `awx-import:${e}`;
export const entityMeta = (e: EntityKey) => {
  const m = ENTITY_META.find((x) => x.key === e);
  if (!m) throw new Error(`Unknown entity ${e}`);
  return m;
};

function fresh(entity: EntityKey): Session {
  return {
    entity, step: 0, fileName: null, sheets: [], sheet: null, headers: [], raw: [], mappings: [],
    aiFields: [], aiNotes: [], edits: {}, excluded: [], strategy: "skip", policy: "skip-bad-rows",
    dryRun: null, commit: null, version: 0,
  };
}

function withEdits(base: IndexedRow[], edits: Session["edits"]): IndexedRow[] {
  const rows = base.slice();
  for (const [i, e] of Object.entries(edits)) {
    const r = rows[Number(i)];
    if (r) rows[Number(i)] = { index: r.index, data: { ...r.data, ...e } };
  }
  return rows;
}

function validateAll(entity: EntityKey, rows: IndexedRow[], excluded: number[]) {
  const ex = new Set(excluded);
  return validateRows(entityMeta(entity), ex.size ? rows.filter((r) => !ex.has(r.index)) : rows, ROW_VALIDATORS[entity]);
}

function sessionOf(s: ImportState): Session {
  const { entity, step, fileName, sheets, sheet, headers, raw, mappings, aiFields, aiNotes, edits, excluded, strategy, policy, dryRun, commit, version } = s;
  return { entity, step, fileName, sheets, sheet, headers, raw, mappings, aiFields, aiNotes, edits, excluded, strategy, policy, dryRun, commit, version };
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function persist(s: ImportState) {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const full = sessionOf(s);
    const attempts: Session[] = [full, { ...full, dryRun: null }, { ...full, dryRun: null, raw: [] }];
    for (const data of attempts) {
      try {
        sessionStorage.setItem(key(s.entity), JSON.stringify(data));
        return;
      } catch {}
    }
  }, 400);
}

function restore(entity: EntityKey): Session | null {
  try {
    const txt = sessionStorage.getItem(key(entity));
    return txt ? { ...fresh(entity), ...(JSON.parse(txt) as Session), entity } : null;
  } catch {
    return null;
  }
}

let validateTimer: ReturnType<typeof setTimeout> | undefined;

export const useImport = create<ImportState>()((set, get) => {
  const bump = (p: Partial<ImportState>) => {
    set((s) => ({ ...p, version: s.version + 1 }));
    persist(get());
  };

  return {
    ...fresh("clients"),
    base: [],
    rows: [],
    errors: [],
    focus: null,

    load(entity) {
      const s = restore(entity) ?? fresh(entity);
      set({ ...s, base: [], rows: [], errors: [], focus: null });
      if (s.raw.length && s.mappings.length) get().buildRows();
      if (!s.raw.length && s.step > 0) set({ step: 0 });
    },

    reset() {
      try {
        sessionStorage.removeItem(key(get().entity));
      } catch {}
      set({ ...fresh(get().entity), base: [], rows: [], errors: [], focus: null });
    },

    patch(p) {
      set(p);
      persist(get());
    },

    setStep(step) {
      if (step === 2 && get().step < 2) get().buildRows();
      set({ step });
      persist(get());
    },

    setFile(p) {
      const cur = get();
      const same = cur.fileName === p.fileName && cur.headers.join("\u0000") === p.headers.join("\u0000") && cur.mappings.length > 0;
      if (same) {
        bump({ ...p, mappings: cur.mappings, dryRun: null, commit: null });
        get().buildRows();
        return;
      }
      bump({ ...p, edits: {}, excluded: [], aiFields: [], aiNotes: [], dryRun: null, commit: null, base: [], rows: [], errors: [] });
    },

    setMappings(mappings, ai) {
      bump({ mappings, aiFields: ai ? ai.fields : get().aiFields, aiNotes: ai ? ai.notes : get().aiNotes, commit: null });
    },

    buildRows() {
      const { entity, raw, mappings, edits, excluded } = get();
      const base = applyMappings(raw, mappings, entityMeta(entity).fields);
      const rows = withEdits(base, edits);
      set({ base, rows, errors: validateAll(entity, rows, excluded) });
    },

    editCells(changes) {
      if (!changes.length) return;
      const { base, entity } = get();
      const edits = { ...get().edits };
      const rows = get().rows.slice();
      const touched = new Set<number>();
      for (const { row, field, value } of changes) {
        const orig = base[row]?.data[field] ?? null;
        const e = { ...(edits[row] ?? {}) };
        if (value === orig) delete e[field];
        else e[field] = value;
        if (Object.keys(e).length) edits[row] = e;
        else delete edits[row];
        rows[row] = { index: row, data: { ...rows[row].data, [field]: value } };
        touched.add(row);
      }
      const changed = [...touched].map((i) => rows[i]);
      const rowErrs = validateRows(entityMeta(entity), changed, ROW_VALIDATORS[entity]);
      const errors = get().errors.filter((x) => !touched.has(x.row)).concat(rowErrs);
      bump({ edits, rows, errors });
      get().revalidate();
    },

    revertCell(row, field) {
      get().editCells([{ row, field, value: get().base[row]?.data[field] ?? null }]);
    },

    setExcluded(indices, excluded) {
      const cur = new Set(get().excluded);
      for (const i of indices) {
        if (excluded) cur.add(i);
        else cur.delete(i);
      }
      bump({ excluded: [...cur].sort((a, b) => a - b) });
      get().revalidate();
    },

    revalidate() {
      clearTimeout(validateTimer);
      validateTimer = setTimeout(() => {
        const { entity, rows, excluded } = get();
        set({ errors: validateAll(entity, rows, excluded) });
      }, 350);
    },

    setFocus(focus) {
      set({ focus });
    },
  };
});

export function isStale(s: Pick<Session, "dryRun" | "version">) {
  return !!s.dryRun && s.dryRun.version !== s.version;
}
