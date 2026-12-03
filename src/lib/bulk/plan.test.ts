import { test } from "node:test";
import assert from "node:assert/strict";
import { planTabs, type Tab } from "./plan";

const tab = (name: string, rows: Record<string, string>[]): Tab => ({ name, headers: Object.keys(rows[0]), rows });

test("plans a multi-tab shop export: order, merge, links, line pricing", () => {
  const tabs = [
    tab("Summary", [{ Shop: "Genesis", Owner: "Cory" }]),
    tab("Invoices", [
      { "Source ID": "INV-1", "Invoice #": "1", Client: "Ann Lee", "Client Source ID": "C-1", Total: "$100.00" },
      { "Source ID": "INV-2", "Invoice #": "2", Client: "Bob Ray", "Client Source ID": "C-2", Total: "$0.00" },
    ]),
    tab("Invoice Line Items", [
      { "Source ID": "INV-1-L1", "Invoice Source ID": "INV-1", Service: "Paint", Qty: "1", "Line Price (from description)": "$60.00" },
      { "Source ID": "INV-1-L2", "Invoice Source ID": "INV-1", Service: "PDR", Qty: "2", "Line Price (from description)": "$20.00" },
    ]),
    tab("Invoice Vehicles", [{ "Source ID": "INV-1-V1", "Invoice Source ID": "INV-1", "Vehicle Total": "$100.00" }]),
    tab("Vehicles", [{ "Source ID": "V-1", VIN: "1FMCU9GDXJUB70905", Make: "Ford", Model: "Escape", "Owner Client Source ID": "C-1" }]),
    tab("Clients", [
      { "Source ID": "C-1", "Client Name": "Ann Lee", Email: "a@x.com", "AutoWorx Customer Type": "Fleet" },
      { "Source ID": "C-2", "Client Name": "Bob Ray", Email: "b@x.com", "AutoWorx Customer Type": "Retail" },
    ]),
    tab("Estimates", [{ "Source ID": "EST-1", Client: "Ann Lee", "Client Source ID": "C-1", Total: "$5.00" }]),
  ];
  const steps = planTabs(tabs);
  const by = (n: string) => steps.find((s) => s.tab === n)!;
  const src = (n: string, f: string) => by(n).mappings.find((m) => m.field === f);

  assert.equal(by("Summary").entity, null);
  assert.equal(by("Invoice Vehicles").entity, null, "second detail tab is not imported twice");
  assert.ok(!steps.some((s) => s.tab === "Invoice Line Items"), "line items are merged into invoices");
  assert.equal(by("Invoices").rows.length, 3, "2 lines for INV-1 + header-only INV-2");

  assert.equal(src("Clients", "legacyId")?.source, "Source ID");
  assert.equal(src("Clients", "isFleet")?.source, "AutoWorx Customer Type");
  assert.equal(src("Vehicles", "clientRef")?.source, "Owner Client Source ID");
  assert.equal(src("Invoices", "clientRef")?.source, "Client Source ID");
  assert.equal(src("Invoices", "legacyId")?.source, "Source ID");
  assert.equal(src("Invoices", "laborRate")?.source, "Line Price (from description)");
  assert.equal(src("Invoices", "laborHours")?.source, "Qty");
  assert.equal(src("Invoices", "materialName")?.source ?? null, null);
  assert.equal(src("Estimates", "type")?.constant, "Estimate");
});

test("invoice status never lands in the shop column", () => {
  const steps = planTabs([tab("Invoices", [{ "Source ID": "I-1", Status: "Closed", "Payment Status": "Unpaid", Service: "Paint", Total: "$1.00" }])]);
  const m = (f: string) => steps[0].mappings.find((x) => x.field === f)?.source ?? null;
  assert.equal(m("column"), null);
  assert.equal(m("status"), "Status");
});
