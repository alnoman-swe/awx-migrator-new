import { test, after } from "node:test";
import assert from "node:assert/strict";
import { db } from "@/lib/db";
import type { DuplicateStrategy, EntityKey, ImportContext, IndexedRow, JournalEntry, MappedRow } from "@/lib/types";
import { servicesEntity } from "./services";
import { laborEntity } from "./labor";
import { materialsEntity } from "./materials";
import { laborValidateRow } from "./fields/labor";
import { materialsValidateRow } from "./fields/materials";

class Rollback extends Error {}
const rows = (...data: MappedRow[]): IndexedRow[] => data.map((d, index) => ({ index, data: d }));

async function inTx(fn: (mk: (s: DuplicateStrategy) => ImportContext & { log: JournalEntry[] }) => Promise<void>) {
  const ids = new Map<string, string | number>();
  try {
    await db.$transaction(
      async (tx) => {
        const log: JournalEntry[] = [];
        const cache = new Map<string, unknown>();
        await fn((strategy) => ({
          tx,
          companyId: 1,
          strategy,
          cache,
          log,
          idMap: {
            get: (e: EntityKey, l: string) => ids.get(`${e}:${l}`),
            set: (e: EntityKey, l: string, id: string | number) => void ids.set(`${e}:${l}`, id),
          },
          journal: {
            created: (model, id) => void log.push({ model, id, op: "create" }),
            updated: (model, id, before) => void log.push({ model, id, op: "update", before }),
          },
        }));
        throw new Rollback();
      },
      { timeout: 60000 },
    );
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
}

after(() => db.$disconnect());

test("validators", () => {
  assert.equal(laborValidateRow({ hours: 1, charge: 10, discount: 20 })[0]?.field, "discount");
  assert.deepEqual(laborValidateRow({ hours: 1, charge: 10, discount: 5 }), []);
  assert.equal(materialsValidateRow({ sell: null })[0]?.severity, "warning");
  assert.equal(materialsValidateRow({ sell: 5, cost: -1 })[0]?.field, "cost");
});

test("services: create, skip, update", async () => {
  await inTx(async (mk) => {
    const name = `Mig Svc ${Date.now()}`;
    const c = mk("skip");
    const [r] = await servicesEntity.importBatch(c, rows({ legacyId: "S1", name, category: "Mig Cat", description: "d" }));
    assert.equal(r.status, "created");
    const svc = await c.tx.service.findUniqueOrThrow({ where: { id: Number(r.id) } });
    assert.equal(svc.canned, true);
    assert.ok(svc.categoryId);
    const [s] = await servicesEntity.importBatch(c, rows({ name: name.toUpperCase() }));
    assert.equal(s.status, "skipped");
    assert.equal(s.id, r.id);
    const u = mk("update");
    const [up] = await servicesEntity.importBatch(u, rows({ legacyId: "S1", name, description: "new" }));
    assert.equal(up.status, "updated");
    assert.deepEqual(u.log.at(-1)?.before, { name, description: "d" });
    assert.equal((await u.tx.service.findUniqueOrThrow({ where: { id: Number(r.id) } })).description, "new");
  });
});

test("labor: defaults, tags, bad number", async () => {
  await inTx(async (mk) => {
    const c = mk("create");
    const [r] = await laborEntity.importBatch(
      c,
      rows({ legacyId: "L1", name: `Mig Labor ${Date.now()}`, hours: "1.25", charge: "$120", tags: "brakes, front, brakes" }),
    );
    const labor = await c.tx.labor.findUniqueOrThrow({ where: { id: Number(r.id) }, include: { tags: { include: { tag: true } } } });
    assert.equal(labor.hours?.toString(), "1.25");
    assert.equal(labor.discount?.toString(), "0");
    assert.equal(labor.cannedLabor, true);
    assert.deepEqual(labor.tags.map((t) => t.tag.name).sort(), ["brakes", "front"]);
    assert.ok(labor.tags.every((t) => t.tag.type === "GENERAL"));
    await assert.rejects(laborEntity.importBatch(c, rows({ name: "x", hours: "abc" })), { field: "hours" });
    await assert.rejects(laborEntity.importBatch(c, rows({ name: null })), { field: "name" });
  });
});

test("materials: vendor, catalog-only match", async () => {
  await inTx(async (mk) => {
    const c = mk("skip");
    const name = `Mig Pad ${Date.now()}`;
    const [r] = await materialsEntity.importBatch(
      c,
      rows({ legacyId: "M1", name, vendor: "Mig Parts Co", category: "Brakes", sell: 89.99, cost: 40, tags: "oem" }),
    );
    assert.equal(r.status, "created");
    const m = await c.tx.material.findUniqueOrThrow({ where: { id: Number(r.id) }, include: { vendor: true, tags: true } });
    assert.equal(m.vendor?.companyName, "Mig Parts Co");
    assert.equal(m.quantity?.toString(), "1");
    assert.equal(m.invoiceId, null);
    assert.equal(m.tags.length, 1);
    const [s] = await materialsEntity.importBatch(c, rows({ legacyId: "M1", name }));
    assert.equal(s.status, "skipped");
    assert.ok(c.log.some((j) => j.model === "Material" && j.op === "create"));
  });
});
