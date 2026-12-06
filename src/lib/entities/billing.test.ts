import { test, after } from "node:test";
import assert from "node:assert/strict";
import { db } from "@/lib/db";
import { RowError, type DuplicateStrategy, type EntityKey, type ImportContext, type IndexedRow, type JournalEntry, type MappedRow } from "@/lib/types";
import { invoicesEntity } from "./invoices";
import { paymentsEntity } from "./payments";
import { invoicesValidateRow } from "./fields/invoices";
import { normalizePayment, paymentsValidateRow } from "./fields/payments";

class Rollback extends Error {}
const rows = (...data: MappedRow[]): IndexedRow[] => data.map((d, index) => ({ index, data: d }));
type Ctx = ImportContext & { log: JournalEntry[] };

async function inTx(fn: (mk: (s: DuplicateStrategy) => Ctx) => Promise<void>) {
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
  assert.equal(invoicesValidateRow({ type: "Quote" }).length, 0);
  assert.equal(invoicesValidateRow({ type: "banana" })[0]?.field, "type");
  assert.equal(invoicesValidateRow({ grandTotal: -1 })[0]?.field, "grandTotal");
  assert.equal(invoicesValidateRow({ materialSell: 5 })[0]?.field, "materialName");
  assert.equal(invoicesValidateRow({ laborHours: 2 })[0]?.field, "laborName");
  assert.deepEqual(invoicesValidateRow({ laborHours: 2, serviceName: "Brakes" }), []);
  assert.equal(paymentsValidateRow({ amount: 0 })[0]?.field, "amount");
  assert.deepEqual(normalizePayment("Credit Card"), { type: "CARD", cardType: "OTHER", method: null });
  assert.deepEqual(normalizePayment("visa"), { type: "CARD", cardType: "VISA", method: null });
  assert.equal(normalizePayment("Cheque").type, "CHECK");
  assert.deepEqual(normalizePayment("Zelle"), { type: "OTHER", cardType: null, method: "Zelle" });
  assert.equal(normalizePayment(null).type, "OTHER");
});

test("invoices + payments end to end", async () => {
  await inTx(async (mk) => {
    const c = mk("skip");
    const email = `bill-${Date.now()}@example.com`;
    const client = await c.tx.client.create({ data: { firstName: "Bill", lastName: "Test", email, companyId: 1 } });
    const num = `9${Date.now()}`;
    const res = await invoicesEntity.importBatch(
      c,
      rows(
        { legacyId: num, clientEmail: email, date: "2024-03-05", taxRate: 10, discount: 30, paid: 50, status: "Paid", serviceName: "Brake Job", laborName: "Replace pads", laborHours: 2, laborRate: 100, itemDiscount: 10 },
        { legacyId: num, materialName: "Pads", materialQty: 2, materialCost: 20, materialSell: 50, materialVendor: "Mig Parts Co" },
      ),
    );
    assert.equal(res.length, 2);
    assert.equal(res[0].status, "created");
    assert.equal(res[0].id, num);
    const inv = await c.tx.invoice.findUniqueOrThrow({ where: { id: num }, include: { invoiceItems: { include: { materials: true, labor: true } }, customDiscounts: true, column: true, status: true } });
    assert.equal(inv.clientId, client.id);
    assert.equal(inv.type, "Invoice");
    assert.equal(inv.column?.title, "In Progress");
    assert.equal(inv.isWorkOrder, true);
    assert.equal(inv.status?.name, "Paid");
    assert.equal(Number(inv.subtotal), 300);
    assert.equal(Number(inv.discount), 30);
    assert.equal(Number(inv.tax), 10);
    assert.equal(Number(inv.grandTotal), 280);
    assert.equal(Number(inv.totalPayment), 50);
    assert.equal(Number(inv.due), 230);
    assert.equal(inv.profit, 280 - 240);
    assert.equal(inv.createdAt.toISOString().slice(0, 10), "2024-03-05");
    assert.equal(inv.invoiceItems.length, 2);
    assert.equal(Number(inv.invoiceItems[0].labor?.charge), 100);
    assert.equal(inv.invoiceItems[1].materials[0].invoiceId, num);
    assert.deepEqual(inv.customDiscounts.map((d) => Number(d.amount)), [20]);
    assert.equal(inv.serviceIndex, JSON.stringify([inv.invoiceItems[0].serviceId, null]));
    assert.ok(c.log.some((j) => j.model === "Invoice" && j.id === num && j.op === "create"));

    const again = await invoicesEntity.importBatch(c, rows({ legacyId: num, internalNotes: "x" }));
    assert.equal(again[0].status, "skipped");

    const u = mk("update");
    const upd = await invoicesEntity.importBatch(u, rows({ legacyId: num, internalNotes: "updated", grandTotal: 300, serviceName: "Ignored" }));
    assert.equal(upd[0].status, "updated");
    const after1 = await u.tx.invoice.findUniqueOrThrow({ where: { id: num }, include: { invoiceItems: true } });
    assert.equal(after1.internalNotes, "updated");
    assert.equal(Number(after1.due), 250);
    assert.equal(after1.invoiceItems.length, 2);
    const snap = u.log.find((j) => j.op === "update" && j.model === "Invoice");
    assert.equal(snap?.before?.internalNotes, null);
    assert.equal(Number(snap?.before?.grandTotal), 280);

    const est = await invoicesEntity.importBatch(c, rows({ legacyId: `EST-${num}`, type: "Quote", clientEmail: email, subtotal: 100, taxAmount: 8 }));
    const estId = String(est[0].id);
    assert.match(estId, /^\d{10}$/);
    const e = await c.tx.invoice.findUniqueOrThrow({ where: { id: estId } });
    assert.equal(e.type, "Estimate");
    assert.equal(Number(e.grandTotal), 108);
    assert.equal(Number(e.tax), 8);
    assert.match(e.internalNotes ?? "", /EST-/);

    const merged = await invoicesEntity.importBatch(c, rows(
      { legacyId: `M-${num}`, clientEmail: email, serviceName: "Oil Change", laborName: "Oil", laborHours: 0.5, laborRate: 100 },
      { legacyId: `M-${num}`, serviceName: "oil change", materialName: "Oil 5qt", materialSell: 30 },
      { legacyId: `M-${num}`, serviceName: "Oil Change", materialName: "Filter", materialSell: 10 },
      { legacyId: `M-${num}`, serviceName: "Wipers", materialName: "Blade", materialSell: 20 },
    ));
    const mi = await c.tx.invoiceItem.findMany({ where: { invoiceId: String(merged[0].id) }, include: { materials: true }, orderBy: { id: "asc" } });
    assert.deepEqual(mi.map((i) => [!!i.laborId, i.materials.length]), [[true, 2], [false, 1]]);

    await assert.rejects(invoicesEntity.importBatch(c, rows({ legacyId: `BIG-${num}`, grandTotal: 1000000 })), RowError);
    await assert.rejects(invoicesEntity.importBatch(c, rows({ legacyId: `COL-${num}`, column: "Nope" })), RowError);
    await assert.rejects(invoicesEntity.importBatch(c, rows({ legacyId: `CL-${num}`, clientEmail: "nobody@nowhere.zz" })), RowError);

    const pays = await paymentsEntity.importBatch(
      c,
      rows(
        { invoiceRef: num, date: "2024-03-06", amount: 100, type: "Visa", cardLast4: "4111111111111111" },
        { invoiceRef: `EST-${num}`, amount: 8, type: "Zelle", notes: "n" },
      ),
    );
    assert.deepEqual(pays.map((p) => p.status), ["created", "created"]);
    const p1 = await c.tx.payment.findUniqueOrThrow({ where: { id: Number(pays[0].id) }, include: { card: true } });
    assert.equal(p1.card?.cardType, "VISA");
    assert.equal(p1.card?.creditCard, "1111");
    assert.equal(Number(p1.dueAfterPayment), 200, "paid=50 summary is replaced by payment records, not added");
    const inv2 = await c.tx.invoice.findUniqueOrThrow({ where: { id: num } });
    assert.equal(Number(inv2.totalPayment), 100);
    assert.equal(Number(inv2.due), 200);
    const p2 = await c.tx.payment.findUniqueOrThrow({ where: { id: Number(pays[1].id) }, include: { other: { include: { paymentMethod: true } } } });
    assert.equal(p2.other?.paymentMethod?.name, "Zelle");
    const e2 = await c.tx.invoice.findUniqueOrThrow({ where: { id: estId } });
    assert.equal(e2.type, "Invoice");
    assert.equal(Number(e2.due), 100);
    await invoicesEntity.importBatch(u, rows({ legacyId: `EST-${num}`, type: "Quote" }, { legacyId: num, paid: 999 }));
    const e3 = await u.tx.invoice.findUniqueOrThrow({ where: { id: estId } });
    assert.equal(e3.type, "Invoice", "re-import must not turn a paid (converted) estimate back into an estimate");
    assert.equal(Number((await u.tx.invoice.findUniqueOrThrow({ where: { id: num } })).totalPayment), 100, "paid is ignored once payments exist");

    c.cache.clear();
    const dup = await paymentsEntity.importBatch(c, rows({ invoiceRef: num, date: "2024-03-06", amount: 100, type: "cash" }));
    assert.equal(dup[0].status, "skipped");
    const more = await paymentsEntity.importBatch(c, rows({ invoiceRef: num, date: "2024-03-07", amount: 25, type: "cash" }));
    assert.equal(more[0].status, "created");
    const inv3 = await c.tx.invoice.findUniqueOrThrow({ where: { id: num } });
    assert.deepEqual([Number(inv3.totalPayment), Number(inv3.due)], [125, 175]);
    await assert.rejects(paymentsEntity.importBatch(c, rows({ invoiceRef: "NOPE-1", amount: 5 })), RowError);
  });
});

test("invoice relations: fall back through vehicle, link traded vehicles with a warning", async () => {
  await inTx(async (mk) => {
    const c = mk("skip");
    const t = Date.now();
    const owner = await c.tx.client.create({ data: { firstName: "Owner", email: `own-${t}@example.com`, companyId: 1 } });
    const other = await c.tx.client.create({ data: { firstName: "Other", email: `oth-${t}@example.com`, companyId: 1 } });
    const vin = `VIN${t}`;
    await c.tx.vehicle.create({ data: { vin, clientId: owner.id, companyId: 1 } });

    const r = await invoicesEntity.importBatch(c, rows({ legacyId: `FB-${t}`, clientRef: "missing-legacy", vin, serviceName: "x" }));
    assert.equal((await c.tx.invoice.findUniqueOrThrow({ where: { id: String(r[0].id) } })).clientId, owner.id, "unknown client ref resolves via the vehicle's owner");

    const [mm] = await invoicesEntity.importBatch(c, rows({ legacyId: `MM-${t}`, clientEmail: other.email, vin, serviceName: "x" }));
    assert.equal(mm.status, "created", "a vehicle now owned by another client still links (dealer trade-ins)");
    assert.match(mm.message ?? "", /now belongs to client/);
    const mi = await c.tx.invoice.findUniqueOrThrow({ where: { id: String(mm.id) } });
    assert.equal(mi.clientId, other.id);
    assert.ok(mi.vehicleId);
  });
});

test("re-import after a lost id map matches invoices by their legacy tag, not duplicating them", async () => {
  await inTx(async (mk) => {
    const c = mk("skip");
    const legacy = `MTRX-INV-${Date.now()}`;
    const [a] = await invoicesEntity.importBatch(c, rows({ legacyId: legacy, serviceName: "Paint" }));
    const fresh = { ...mk("skip"), idMap: { get: () => undefined, set: () => undefined } };
    const [b] = await invoicesEntity.importBatch(fresh, rows({ legacyId: legacy, serviceName: "Paint" }));
    assert.equal(b.status, "skipped");
    assert.equal(b.id, a.id);
    const [p] = await invoicesEntity.importBatch(fresh, rows({ legacyId: legacy.slice(0, -1), serviceName: "Paint" }));
    assert.equal(p.status, "created", "a prefix of another legacy number must not match");
  });
});
