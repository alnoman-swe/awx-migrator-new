import { test, after } from "node:test";
import assert from "node:assert/strict";
import { db } from "@/lib/db";
import type { DuplicateStrategy, EntityKey, ImportContext, IndexedRow, JournalEntry, MappedRow } from "@/lib/types";
import { RowError } from "@/lib/types";
import { vendorsEntity } from "./vendors";
import { clientsEntity } from "./clients";
import { vehiclesEntity } from "./vehicles";
import { leadsEntity } from "./leads";
import { vehiclesValidateRow } from "./fields/vehicles";
import { clientsValidateRow } from "./fields/clients";
import { findColumn } from "./lookups";
import { normalizePhone, resolveClient } from "./resolve";

class Rollback extends Error {}
const rows = (...data: MappedRow[]): IndexedRow[] => data.map((d, index) => ({ index, data: d }));
const u = Date.now().toString().slice(-7);
type Mk = (s: DuplicateStrategy) => ImportContext & { log: JournalEntry[] };

async function inTx(fn: (mk: Mk, tx: ImportContext["tx"]) => Promise<void>) {
  const ids = new Map<string, string | number>();
  const log: JournalEntry[] = [];
  const cache = new Map<string, unknown>();
  try {
    await db.$transaction(
      async (tx) => {
        await fn(
          (strategy) => ({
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
          }),
          tx,
        );
        throw new Rollback();
      },
      { timeout: 60000 },
    );
  } catch (e) {
    if (!(e instanceof Rollback)) throw e;
  }
}

after(() => db.$disconnect());

test("validators and phone", () => {
  assert.equal(vehiclesValidateRow({ vin: "123", make: "Ford" })[0]?.severity, "warning");
  assert.equal(vehiclesValidateRow({ clientRef: "1" }).find((e) => e.field === "make")?.severity, "error");
  assert.equal(clientsValidateRow({ customerCompany: "Acme", email: "a@b.c" }).length, 0);
  assert.equal(clientsValidateRow({})[0]?.field, "firstName");
  assert.equal(normalizePhone("+1 (678) 478-7306"), "+16784787306");
  assert.equal(normalizePhone("1-678-478-7306"), "6784787306");
});

test("vendors, clients, vehicles, leads import + duplicates", async () => {
  await inTx(async (mk, tx) => {
    const v = await vendorsEntity.importBatch(mk("skip"), rows({ legacyId: "V1", companyName: `Napa ${u}`, phone: "(555) 111-2222" }));
    assert.equal(v[0].status, "created");
    const v2 = await vendorsEntity.importBatch(mk("skip"), rows({ companyName: `NAPA ${u}` }));
    assert.equal(v2[0].status, "skipped");
    assert.equal(v2[0].id, v[0].id);

    const email = `crm${u}@test.local`;
    const c = await clientsEntity.importBatch(
      mk("skip"),
      rows(
        { legacyId: "C1", firstName: "John", lastName: "Doe", email, mobile: `1555${u}`, source: `Src ${u}`, tag: `Vip ${u}`, isFleet: true, createdAt: "2019-05-01" },
        { legacyId: "C2", customerCompany: `Acme ${u}` },
        { legacyId: "C3", firstName: "Dup", mobile: `555${u}` },
      ),
    );
    assert.deepEqual(c.map((r) => r.status), ["created", "created", "skipped"]);
    assert.equal(c[2].id, c[0].id);
    const john = await tx.client.findUniqueOrThrow({ where: { id: Number(c[0].id) }, include: { fleet: true, conversationsTrack: true, tag: true } });
    assert.equal(john.mobile, `555${u}`);
    assert.equal(john.tag?.type, "CLIENT");
    assert.ok(john.fleet && john.conversationsTrack);
    assert.equal(john.createdAt.getUTCFullYear(), 2019);
    const acme = await tx.client.findUniqueOrThrow({ where: { id: Number(c[1].id) } });
    assert.equal(acme.firstName, `Acme ${u}`);

    const up = await clientsEntity.importBatch(mk("update"), rows({ email: email.toUpperCase(), city: "Austin" }));
    assert.equal(up[0].status, "updated");
    const ctx = mk("update");
    assert.deepEqual(ctx.log.at(-1)?.before, { email: john.email, city: null });

    assert.equal(await resolveClient(ctx, { phone: `+1 555-${u}` }, 0, "x"), john.id);
    assert.equal(await resolveClient(ctx, { name: `Acme ${u}` }, 0, "x"), acme.id);
    await assert.rejects(resolveClient(ctx, { legacyId: "nope" }, 4, "clientRef"), (e) => e instanceof RowError && e.index === 4);

    const veh = await vehiclesEntity.importBatch(
      mk("skip"),
      rows(
        { legacyId: "VH1", clientRef: "C1", year: 2015, make: "Ford", model: "F-150", vin: `1ftfw1et5df${u.slice(0, 6)}`, color: `Blue ${u}` },
        { clientEmail: email, vin: `1FTFW1ET5DF${u.slice(0, 6)}` },
        { clientRef: "C2", year: 2010, make: "Honda", model: "Civic" },
        { clientRef: "C2", year: "2010", make: "honda", model: "civic" },
      ),
    );
    assert.deepEqual(veh.map((r) => r.status), ["created", "skipped", "created", "skipped"]);
    const truck = await tx.vehicle.findUniqueOrThrow({ where: { id: Number(veh[0].id) }, include: { color: true } });
    assert.equal(truck.clientId, john.id);
    assert.equal(truck.vin, `1FTFW1ET5DF${u.slice(0, 6)}`);
    assert.equal(truck.color?.name, `Blue ${u}`);
    await assert.rejects(vehiclesEntity.importBatch(mk("skip"), rows({ clientRef: "missing", make: "X" })), RowError);

    const col = await findColumn(mk("skip"), null, "sales");
    assert.ok(col);
    const leads = await leadsEntity.importBatch(
      mk("skip"),
      rows(
        { clientName: "Jane Roe", clientPhone: `(444) ${u}`, tags: `Hot ${u}, Web ${u}`, createdAt: "2020-01-02T10:00:00Z" },
        { clientName: "Jane Roe", clientPhone: `444${u}`, createdAt: "2020-01-02T10:00:00Z" },
        { clientName: "John Doe", clientEmail: email, column: "New Leads" },
      ),
    );
    assert.deepEqual(leads.map((r) => r.status), ["created", "skipped", "created"]);
    const jane = await tx.lead.findUniqueOrThrow({ where: { id: Number(leads[0].id) }, include: { leadTags: { include: { tag: true } } } });
    assert.equal(jane.source, "Import");
    assert.equal(jane.vehicleInfo, "");
    assert.equal(jane.columnId, col);
    assert.equal(jane.leadTags.length, 2);
    assert.ok(jane.leadTags.every((t) => t.tag.type === "SALES"));
    assert.ok(jane.clientId);
    const johnLead = await tx.lead.findUniqueOrThrow({ where: { id: Number(leads[2].id) } });
    assert.equal(johnLead.clientId, john.id);

    const created = ctx.log.filter((e) => e.op === "create").map((e) => e.model);
    for (const m of ["Vendor", "Client", "Fleet", "ClientConversationTrack", "Source", "Tag", "Vehicle", "VehicleColor", "Lead", "LeadTags"]) {
      assert.ok(created.includes(m), `journal has ${m}`);
    }
  });
});

test("id map never resolves to another company's client", async () => {
  await inTx(async (mk, tx) => {
    const other = await tx.company.create({ data: { name: `Other ${u}` } as never, select: { id: true } });
    const foreign = await tx.client.create({ data: { firstName: "Foreign", companyId: other.id }, select: { id: true } });
    const ctx = mk("skip");
    ctx.idMap.set("clients", `x${u}`, foreign.id); // stale/poisoned map entry pointing at company `other`
    await assert.rejects(resolveClient(ctx, { legacyId: `x${u}` }, 0, "clientRef"), RowError);
  });
});

test("lead with unknown clientRef falls back to email", async () => {
  await inTx(async (mk, tx) => {
    const email = `lead-fb-${u}@example.com`;
    const client = await tx.client.create({ data: { firstName: "Lea", email, companyId: 1 }, select: { id: true } });
    const ctx = mk("create");
    const [r] = await leadsEntity.importBatch(ctx, [{ index: 0, data: { clientName: "Lea", clientEmail: email, clientRef: `nope-${u}` } }]);
    assert.notEqual(r.status, "error");
    const lead = await tx.lead.findUniqueOrThrow({ where: { id: Number(r.id) }, select: { clientId: true } });
    assert.equal(lead.clientId, client.id);
  });
});

test("client without email/phone is matched by name on re-import, not duplicated", async () => {
  await inTx(async (mk, tx) => {
    const name = `Dealer${u}`;
    const [a] = await clientsEntity.importBatch(mk("skip"), rows({ firstName: name, lastName: "Motors" }));
    const [b] = await clientsEntity.importBatch(mk("skip"), rows({ firstName: name, lastName: "Motors" }));
    assert.equal(a.status, "created");
    assert.equal(b.status, "skipped");
    assert.equal(b.id, a.id);
    assert.equal(await tx.client.count({ where: { companyId: 1, firstName: name } }), 1);
    const [c] = await clientsEntity.importBatch(mk("skip"), rows({ firstName: name, lastName: "Motors", email: `d${u}@x.io` }));
    assert.equal(c.status, "created", "with an email, a different email means a different client");
  });
});
