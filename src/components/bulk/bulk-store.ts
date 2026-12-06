"use client";

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { aiMap, commit, dryRun } from "@/lib/api-client";
import { mapStep, planTabs, type Step, type Tab } from "@/lib/bulk/plan";
import { ENTITY_META, ROW_VALIDATORS } from "@/lib/entities/meta";
import { applyMappings } from "@/lib/transform";
import { validateRows } from "@/lib/validate";
import { orderEntities } from "@/components/shell/order";
import type { Session } from "@/store/import-store";
import type { EntityKey, IndexedRow, ProgressEvent, RowResult, RunRecord } from "@/lib/types";

export type Counts = RunRecord["counts"];
export interface StepRun {
  phase: "idle" | "running" | "checked" | "imported" | "waiting" | "failed";
  done: number;
  total: number;
  counts?: Counts;
  results: RowResult[];
  runId?: string;
  message?: string;
}
export interface Msg {
  role: "you" | "migrator";
  text: string;
  tone?: "danger" | "success";
}

const TIER = new Map(orderEntities(ENTITY_META).map((e) => [e.key, e.tier]));
const metaOf = (e: EntityKey) => ENTITY_META.find((m) => m.key === e)!;
const idle = (): StepRun => ({ phase: "idle", done: 0, total: 0, results: [] });

export function rowsOf(s: Step): IndexedRow[] {
  if (!s.entity) return [];
  const ex = new Set(s.excluded);
  return applyMappings(s.rows, s.mappings, metaOf(s.entity).fields)
    .filter((r) => !ex.has(r.index))
    .map((r) => (s.edits?.[r.index] ? { index: r.index, data: { ...r.data, ...s.edits[r.index] } } : r));
}

/** Pick up fixes saved by the import wizard ("Fix" button) for this tab, if its session still belongs to it. */
function withFixes(s: Step): Step {
  if (!s.entity) return s;
  try {
    const saved = JSON.parse(sessionStorage.getItem(`awx-import:${s.entity}`) ?? "null") as Session | null;
    if (!saved || saved.fileName !== s.tab || saved.headers.join("\u0000") !== s.headers.join("\u0000")) return s;
    return { ...s, mappings: saved.mappings.length ? saved.mappings : s.mappings, edits: saved.edits, excluded: saved.excluded };
  } catch {
    return s;
  }
}

export function issuesOf(s: Step) {
  if (!s.entity) return { errors: 0, warnings: 0, badRows: 0 };
  const errs = validateRows(metaOf(s.entity), rowsOf(s), ROW_VALIDATORS[s.entity]);
  const bad = new Set(errs.filter((e) => e.severity === "error").map((e) => e.row));
  return { errors: errs.filter((e) => e.severity === "error").length, warnings: errs.length - bad.size, badRows: bad.size };
}

interface BulkState {
  source: string;
  tabs: Tab[];
  overrides: Record<string, EntityKey | null>;
  steps: Step[];
  runs: Record<string, StepRun>;
  /** Entities committed in this session; dry runs of their dependents no longer wait. */
  imported: EntityKey[];
  messages: Msg[];
  busy: boolean;
  /** Last run started (restored after a refresh to tell an interrupted test from an interrupted import). */
  mode: "dry" | "commit" | null;
  /** Company the current results belong to; approval is only valid for this company. */
  runCompany: number | null;
  say(text: string, role?: Msg["role"], tone?: Msg["tone"]): void;
  addTabs(tabs: Tab[], source: string): void;
  setEntity(id: string, entity: EntityKey | null): void;
  aiRemap(id: string): Promise<void>;
  run(mode: "dry" | "commit", companyId: number): Promise<void>;
  /** Re-read wizard fixes; resets results of tabs that changed. */
  syncFixes(): void;
  clear(): void;
}

/** IndexedDB key/value storage: a workbook plus its results can exceed sessionStorage's ~5 MB. */
const idb: StateStorage = (() => {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = () =>
    (dbp ??= new Promise((ok, fail) => {
      const req = indexedDB.open("awx-migrator", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => ok(req.result);
      req.onerror = () => fail(req.error);
    }));
  const tx = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest) =>
    open().then(
      (db) =>
        new Promise<T>((ok, fail) => {
          const req = fn(db.transaction("kv", mode).objectStore("kv"));
          req.onsuccess = () => ok(req.result as T);
          req.onerror = () => fail(req.error);
        }),
    );
  // Progress events fire many times a second; write the latest state at most every 500 ms.
  const pending = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    getItem: (k) => tx<string | undefined>("readonly", (s) => s.get(k)).then((v) => v ?? null),
    setItem: (k, v) => {
      clearTimeout(pending.get(k));
      pending.set(k, setTimeout(() => (pending.delete(k), void tx("readwrite", (s) => s.put(v, k)).catch(() => {})), 500));
    },
    removeItem: (k) => tx("readwrite", (s) => s.delete(k)).then(() => undefined),
  };
})();

function replan(tabs: Tab[], overrides: BulkState["overrides"]): Step[] {
  const base = planTabs(tabs).map((s) => (s.tab in overrides ? { ...s, entity: overrides[s.tab] } : s));
  const steps = base.map((s) => (s.entity ? withFixes({ ...s, mappings: mapStep(s, s.entity, base) }) : { ...s, mappings: [] }));
  return steps.sort((a, b) => (a.entity ? TIER.get(a.entity)! : 99) - (b.entity ? TIER.get(b.entity)! : 99));
}

export const useBulk = create<BulkState>()(persist((set, get) => ({
  source: "",
  tabs: [],
  overrides: {},
  steps: [],
  runs: {},
  imported: [],
  runCompany: null,
  mode: null,
  messages: [{ role: "migrator", text: "" }],
  busy: false,

  say(text, role = "migrator", tone) {
    set((s) => ({ messages: [...s.messages, { role, text, tone }] }));
  },

  addTabs(tabs, source) {
    const names = new Set(tabs.map((t) => t.name));
    const all = [...get().tabs.filter((t) => !names.has(t.name)), ...tabs];
    const steps = replan(all, get().overrides);
    set({ tabs: all, steps, runs: {}, source: get().source ? `${get().source} + ${source}` : source });
    const used = steps.filter((s) => s.entity).length;
    get().say(`Loaded ${source}: ${used} of ${steps.length} tab${steps.length === 1 ? "" : "s"} will be imported. Check the list below, then click Test run.`);
  },

  setEntity(id, entity) {
    const step = get().steps.find((s) => s.id === id);
    if (!step) return;
    const overrides = { ...get().overrides, [step.tab]: entity };
    set({ overrides, steps: replan(get().tabs, overrides), runs: {} });
  },

  async aiRemap(id) {
    const step = get().steps.find((s) => s.id === id);
    if (!step?.entity) return;
    const ai = await aiMap(step.entity, step.headers, step.rows.slice(0, 8));
    const mappings = mapStep(step, step.entity, get().steps, ai.mappings);
    set((s) => ({ steps: s.steps.map((x) => (x.id === id ? { ...x, mappings } : x)), runs: { ...s.runs, [id]: idle() } }));
    get().say(`Claude re-mapped "${step.tab}". ${ai.notes.join(" ")}`.trim());
  },

  async run(mode, companyId) {
    set({ mode });
    const steps = get().steps.filter((s) => s.entity);
    // "imported" is per company: never let another company's import unblock this one's dependents.
    if (get().runCompany !== companyId) set({ imported: [] });
    set({ busy: true, runCompany: companyId, runs: Object.fromEntries(steps.map((s) => [s.id, idle()])) });
    const put = (id: string, p: Partial<StepRun>) => set((s) => ({ runs: { ...s.runs, [id]: { ...s.runs[id], ...p } } }));
    const pending = new Set(steps.map((s) => s.entity!).filter((e) => !get().imported.includes(e)));
    get().say(mode === "dry" ? "Testing… nothing is saved." : "Importing…");

    for (const step of steps) {
      const entity = step.entity!;
      const blockers = metaOf(entity).dependsOn.filter((d) => pending.has(d) && d !== entity);
      if (mode === "dry" && blockers.length) {
        put(step.id, { phase: "waiting", message: `Checked during import (needs ${blockers.join(", ")})` });
        continue;
      }
      const rows = rowsOf(step);
      put(step.id, { phase: "running", total: rows.length });
      const results: RowResult[] = [];
      let fatal: string | undefined;
      const onEvent = (e: ProgressEvent) => {
        if (e.type === "progress") put(step.id, { done: e.done });
        if (e.type === "rows") results.push(...e.results);
        if (e.type === "done") put(step.id, { counts: e.counts, runId: e.runId });
        if (e.type === "fatal") fatal = e.message;
      };
      const body = { entity, companyId, strategy: "skip" as const, rows };
      try {
        if (mode === "dry") await dryRun(body, onEvent);
        else await commit({ ...body, policy: "skip-bad-rows", fileName: `${get().source} › ${step.tab}`.slice(0, 255) }, onEvent);
      } catch (e) {
        fatal = (e as Error).message;
      }
      put(step.id, { phase: fatal ? "failed" : mode === "dry" ? "checked" : "imported", results, message: fatal });
      if (fatal) get().say(`${step.tab}: stopped. ${fatal}`, "migrator", "danger");
      if (fatal && mode === "commit") break;
      if (!fatal && mode === "commit" && !steps.some((s) => s.entity === entity && get().runs[s.id].phase !== "imported")) {
        pending.delete(entity);
        set((s) => ({ imported: [...new Set([...s.imported, entity])] }));
      }
    }
    set({ busy: false });
    const rs = steps.map((s) => get().runs[s.id]);
    const n = (k: keyof Counts) => rs.reduce((t, r) => t + (r.counts?.[k] ?? 0), 0);
    if (rs.some((r) => r.phase === "failed")) get().say(mode === "dry" ? "Test run hit a problem. Fix it and test again." : "Import stopped. See the list below.", "migrator", "danger");
    else if (mode === "dry") get().say(`Test passed: ${n("created")} new, ${n("skipped")} already exist, ${n("error")} with errors. Nothing was saved. Click Import when ready.`, "migrator", n("error") ? undefined : "success");
    else get().say(`Done: ${n("created")} added, ${n("skipped")} already existed, ${n("error")} failed.`, "migrator", n("error") ? undefined : "success");
  },

  syncFixes() {
    const runs = { ...get().runs };
    let changed = false;
    const steps = get().steps.map((s) => {
      const n = withFixes(s);
      if (JSON.stringify([n.mappings, n.edits, n.excluded]) === JSON.stringify([s.mappings, s.edits, s.excluded])) return s;
      changed = true;
      delete runs[s.id];
      return n;
    });
    if (changed) set({ steps, runs });
  },

  clear() {
    set({ source: "", tabs: [], overrides: {}, steps: [], runs: {}, imported: [], busy: false, runCompany: null, mode: null, messages: get().messages.slice(0, 1) });
  },
}), {
  // Survive a page refresh: keep the workbook, plan and results until the user clicks Clear.
  name: "awx-bulk",
  storage: createJSONStorage(() => idb),
  skipHydration: true, // rehydrated by the Bulk import page (IndexedDB is browser-only)
  partialize: ({ busy: _b, ...rest }) => rest,
  onRehydrateStorage: () => (state) => {
    if (!state) return;
    // A refresh killed the browser loop. The tab that was importing keeps running on the server and finishes;
    // later tabs never started. Re-running is safe: rows already imported are matched and skipped.
    const runs = { ...state.runs };
    let cut = false;
    for (const [id, r] of Object.entries(runs)) {
      if (r.phase !== "running" && !(state.mode === "commit" && r.phase === "idle")) continue;
      cut = true;
      runs[id] = state.mode === "commit"
        ? { ...r, phase: "failed", message: r.phase === "running" ? "Interrupted by refresh; it may have finished (see History)" : "Not started (page was refreshed)" }
        : { phase: "idle", done: 0, total: 0, results: [] };
    }
    if (!cut) return;
    useBulk.setState({ runs, busy: false });
    state.say(state.mode === "commit"
      ? "The page was refreshed during the import. Run the test again, then Import to finish the rest; rows already imported are skipped, not duplicated."
      : "The page was refreshed during the test run. Click Test run to start it again.", "migrator", "danger");
  },
}));
