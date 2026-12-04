import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { db } from "@/lib/db";
import { RowError, type EntityDef, type IndexedRow, type RowResult } from "@/lib/types";
import { makeBatches } from "./batches";
import { rollbackRun } from "./rollback";
import { runImport, type RunOptions } from "./run";
import { getRun, loadIdMap, safeName, saveRun } from "./store";

const P = `T${Date.now()}-`;
const COMPANY = 1;
let OTHER = 0;

const fake: EntityDef = {
  key: "vendors",
  label: "Fake sources",
  description: "test",
  dependsOn: [],
  legacyKey: "legacy",
  matchHint: "name",
  fields: [
    { key: "legacy", label: "Legacy", type: "string", description: "" },
    { key: "name", label: "Name", type: "string", description: "", required: true },
    { key: "ref", label: "Ref", type: "string", description: "" },
    { key: "replaces", label: "Replaces", type: "string", description: "" },
  ],
  async importBatch(ctx, rows) {
    const out: RowResult[] = [];
    for (const r of rows) {
      const name = String(r.data.name);
      if (name.endsWith("BAD")) throw new RowError(r.index, "bad name", "name");
      if (r.data.ref && ctx.idMap.get("vendors", String(r.data.ref)) === undefined) {
        throw new RowError(r.index, `unknown ref ${r.data.ref}`, "ref");
      }
      if (r.data.replaces) {
        const old = await ctx.tx.source.findFirstOrThrow({ where: { companyId: ctx.companyId, name: String(r.data.replaces) } });
        ctx.journal.updated("Source", old.id, old);
        await ctx.tx.source.update({ where: { id: old.id }, data: { name } });
        out.push({ index: r.index, status: "updated", id: old.id });
        continue;
      }
      const companyId = name.endsWith("FK") ? 999_999 : name.endsWith("OTHER") ? OTHER : ctx.companyId;
      const s = await ctx.tx.source.create({ data: { name, companyId } });
      ctx.journal.created("Source", s.id);
      if (r.data.legacy) ctx.idMap.set("vendors", String(r.data.legacy), s.id);
      out.push({ index: r.index, status: "created", id: s.id });
    }
    return out;
  },
};

const rows = (...specs: Partial<Record<"legacy" | "name" | "ref" | "replaces", string | null>>[]): IndexedRow[] =>
  specs.map((d, index) => ({
    index,
    data: { legacy: null, ref: null, replaces: null, ...d, name: d.name === null ? null : P + d.name },
  }));

const snapshot = () =>
  db.source.findMany({ where: { name: { startsWith: P } }, orderBy: { id: "asc" } }).then((s) => JSON.stringify(s));

const run = (r: IndexedRow[], o: Partial<RunOptions> = {}) =>
  runImport({
    entity: "vendors", companyId: COMPANY, strategy: "create", policy: "skip-bad-rows",
    rows: r, dryRun: false, fileName: "t.csv", def: fake, batchSize: 2, ...o,
  });

let dir = "";
before(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "migrator-test-"));
  process.env.MIGRATOR_DATA_DIR = dir;
  await db.source.create({ data: { name: `${P}existing`, companyId: COMPANY } });
  OTHER = (await db.company.create({ data: { name: `${P}other` } })).id;
});
after(async () => {
  await db.source.deleteMany({ where: { name: { startsWith: P } } });
  await db.company.deleteMany({ where: { name: { startsWith: P } } });
  await rm(dir, { recursive: true, force: true });
  await db.$disconnect();
});

describe("batches", () => {
  test("never splits a group", () => {
    const r: IndexedRow[] = ["A", "A", "B", "A", "C", "C", "C", null].map((g, index) => ({ index, data: { g } }));
    const b = makeBatches(r, 3, "g");
    assert.deepEqual(b.map((x) => x.map((y) => y.index)), [[0, 1, 3], [2], [4, 5, 6], [7]]);
  });
  test("plain chunks without groupBy", () => {
    assert.deepEqual(makeBatches(rows({ name: "a" }, { name: "b" }, { name: "c" }), 2).map((b) => b.length), [2, 1]);
  });
  test("store rejects traversal", () => {
    assert.throws(() => safeName("../etc"));
    assert.throws(() => safeName("a/b"));
    assert.equal(safeName("My template 1"), "My template 1");
  });
});

describe("engine", () => {
  test("dry run leaves DB unchanged and resolves in-file refs across batches", async () => {
    const before = await snapshot();
    const s = await run(rows({ legacy: "1", name: "a" }, { name: "b" }, { name: "c", ref: "1" }, { name: "BAD" }, { name: "x FK" }, { name: null }), {
      dryRun: true,
    });
    assert.equal(await snapshot(), before);
    assert.equal(s.runId, undefined);
    assert.deepEqual(s.counts, { created: 3, updated: 0, skipped: 0, error: 3 });
    const byIndex = new Map(s.results.map((r) => [r.index, r]));
    assert.match(byIndex.get(4)!.message!, /Referenced record not found/);
    assert.equal(byIndex.get(5)!.field, "name");
    assert.deepEqual(await loadIdMap(COMPANY), {});
  });

  test("commit + rollback restores exact state, bad rows skipped", async () => {
    const before = await snapshot();
    const s = await run(rows({ legacy: "10", name: "a" }, { name: "BAD" }, { name: "b", ref: "10" }, { name: "y FK" }, { name: "renamed", replaces: `${P}existing` }));
    assert.equal(s.status, "completed");
    assert.deepEqual(s.counts, { created: 2, updated: 1, skipped: 0, error: 2 });
    const names = (await db.source.findMany({ where: { name: { startsWith: P } } })).map((x) => x.name).sort();
    assert.deepEqual(names, [`${P}a`, `${P}b`, `${P}renamed`]);
    assert.ok((await loadIdMap(COMPANY)).vendors?.["10"]);
    const rec = await getRun(s.runId!);
    assert.equal(rec?.journal.length, 3);

    const rb = await rollbackRun(s.runId!);
    assert.equal(rb.ok, true, rb.error);
    assert.equal(await snapshot(), before);
    assert.equal((await loadIdMap(COMPANY)).vendors?.["10"], undefined);
    assert.equal((await getRun(s.runId!))?.status, "rolled-back");
    assert.equal((await rollbackRun(s.runId!)).ok, false);
  });

  test("stop policy halts at first bad row", async () => {
    const s = await run(rows({ name: "s1" }, { name: "s2" }, { name: "s3" }, { name: "BAD" }, { name: "s5" }, { name: "s6" }), {
      policy: "stop",
    });
    assert.equal(s.status, "failed");
    assert.deepEqual(s.counts, { created: 2, updated: 0, skipped: 0, error: 1 });
    assert.equal(await db.source.count({ where: { name: { in: [`${P}s5`, `${P}s6`, `${P}s3`] } } }), 0);
    assert.equal((await rollbackRun(s.runId!)).ok, true);
  });

  test("guards: unknown company; failed rollback changes nothing", async () => {
    const bad = await run(rows({ name: "z" }), { companyId: 987_654 });
    assert.match(bad.fatal ?? "", /does not exist/);

    const s = await run(rows({ name: "parent" }));
    const parentId = Number(s.results[0].id);
    const rec = (await getRun(s.runId!))!;
    await saveRun({ ...rec, journal: [{ model: "NoSuchModel", id: 1, op: "create" }, ...rec.journal] });
    const rb = await rollbackRun(s.runId!);
    assert.equal(rb.ok, false);
    assert.match(rb.error ?? "", /Nothing was changed/);
    assert.equal(await db.source.count({ where: { id: parentId } }), 1);
    await saveRun(rec);
    assert.equal((await rollbackRun(s.runId!)).ok, true);
  });

  test("rollback refuses when rows outside the run reference created rows", async () => {
    const s = await run(rows({ name: "used" }));
    const sourceId = Number(s.results[0].id);
    const outsider = await db.client.create({ data: { firstName: `${P}outsider`, companyId: COMPANY, sourceId } });
    const rb = await rollbackRun(s.runId!);
    assert.equal(rb.ok, false);
    assert.match(rb.error ?? "", /Client .* not created by this run/);
    assert.equal(await db.source.count({ where: { id: sourceId } }), 1);
    await db.client.delete({ where: { id: outsider.id } });
    assert.equal((await rollbackRun(s.runId!)).ok, true);
  });

  test("company guard: a write into another company aborts the run and saves nothing", async () => {
    const before = await snapshot();
    for (const dryRun of [true, false]) {
      const s = await run(rows({ name: "ok" }, { name: "leak OTHER" }), { dryRun });
      assert.equal(s.status, "failed");
      assert.match(s.fatal ?? "", /Company guard.*not the selected company/);
      assert.equal(await snapshot(), before);
      assert.equal(await db.source.count({ where: { companyId: OTHER } }), 0);
    }
  });
});
