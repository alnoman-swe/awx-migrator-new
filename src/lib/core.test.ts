import { test } from "node:test";
import assert from "node:assert/strict";
import { applyMappings, applyTransform as t } from "./transform";
import { summarizeErrors, validateRows } from "./validate";
import { autoMap } from "./automap";
import { parseCsvText, toCsv } from "./csv";
import type { EntityMeta, FieldDef } from "./types";

test("phone", () => {
  assert.equal(t("phone", "(555) 123-4567"), "5551234567");
  assert.equal(t("phone", "+1 555 123 4567"), "5551234567");
  assert.equal(t("phone", "1-555-123-4567 x22"), "5551234567");
  assert.equal(t("phone", "+44 20 7946 0958"), "+442079460958");
});

test("date", () => {
  assert.equal(t("date", "3/4/2021"), "2021-03-04");
  assert.equal(t("date", "25-12-2020"), "2020-12-25");
  assert.equal(t("date", "2020-1-5"), "2020-01-05");
  assert.equal(t("date", "2020-01-05T10:00:00Z"), "2020-01-05");
  assert.equal(t("date", "44197"), "2021-01-01");
  assert.equal(t("date", "1/2/99"), "1999-01-02");
  assert.equal(t("date", "Jan 5, 2020"), "2020-01-05");
  assert.equal(t("date", "2/30/2020"), "2/30/2020");
  assert.equal(t("date", "garbage"), "garbage");
});

test("number / int / bool", () => {
  assert.equal(t("number", "$1,234.50"), "1234.5");
  assert.equal(t("number", "(123.45)"), "-123.45");
  assert.equal(t("number", "abc"), "abc");
  assert.equal(t("int", "2.6"), "3");
  for (const v of ["yes", "Y", "1", "TRUE", "x"]) assert.equal(t("bool", v), "true");
  for (const v of ["no", "n", "0", "false"]) assert.equal(t("bool", v), "false");
  assert.equal(t("bool", "maybe"), "maybe");
});

test("names, title, vehicles, constant", () => {
  assert.equal(t("first_name", "Smith, John"), "John");
  assert.equal(t("last_name", "Smith, John"), "Smith");
  assert.equal(t("first_name", "John Paul Smith"), "John Paul");
  assert.equal(t("last_name", "John Paul Smith"), "Smith");
  assert.equal(t("last_name", "Mr. John Smith Jr"), "Smith Jr");
  assert.equal(t("last_name", "Cher"), "");
  assert.equal(t("title", "mary-jane O'BRIEN"), "Mary-Jane O'Brien");
  assert.equal(t("vehicle_year", "2015 Honda Civic LX"), "2015");
  assert.equal(t("vehicle_make", "2015 Honda Civic LX"), "Honda");
  assert.equal(t("vehicle_model", "2015 Honda Civic LX"), "Civic LX");
  assert.equal(t("vehicle_year", "Honda Civic 2015"), "2015");
  assert.equal(t("vehicle_model", "Honda Civic 2015"), "Civic");
  assert.equal(t("vehicle_make", "'08 Land Rover Range Rover"), "Land Rover");
  assert.equal(t("vehicle_year", "'08 Land Rover Range Rover"), "2008");
  assert.equal(t("constant", "ignored", { constant: "X" }), "X");
});

const fields: FieldDef[] = [
  { key: "legacyId", label: "Legacy ID", type: "string", description: "" },
  { key: "firstName", label: "First Name", type: "string", description: "", required: true, max: 5 },
  { key: "lastName", label: "Last Name", type: "string", description: "" },
  { key: "email", label: "Email", type: "email", description: "", aliases: ["E-mail Address"] },
  { key: "mobile", label: "Mobile", type: "phone", description: "", aliases: ["Cell"] },
  { key: "total", label: "Total", type: "decimal", description: "", maxValue: 999999.99, aliases: ["Amount"] },
  { key: "active", label: "Active", type: "boolean", description: "" },
  { key: "status", label: "Status", type: "enum", description: "", enumValues: ["Pending", "Paid"] },
  { key: "createdAt", label: "Created", type: "date", description: "", aliases: ["Date Added"] },
  { key: "year", label: "Year", type: "int", description: "" },
];
const meta: EntityMeta = { key: "clients", label: "Clients", description: "", fields, dependsOn: [], legacyKey: "legacyId", matchHint: "" };

test("applyMappings types values and uses constant fallback", () => {
  const rows = applyMappings(
    [{ Name: "Doe, Jane", Amt: "$1,200", Act: "Y", St: "paid", Y: "", D: "" }],
    [
      { field: "firstName", source: "Name", transform: "first_name" },
      { field: "lastName", source: "Name", transform: "last_name" },
      { field: "total", source: "Amt", transform: "none" },
      { field: "active", source: "Act", transform: "bool" },
      { field: "status", source: "St", transform: "trim" },
      { field: "year", source: "Y", transform: "int", constant: "2020" },
      { field: "createdAt", source: "D", transform: "date" },
      { field: "email", source: null, transform: "concat", sources: ["Missing"] },
    ],
    fields,
  );
  assert.deepEqual(rows[0], {
    index: 0,
    data: { legacyId: null, firstName: "Jane", lastName: "Doe", email: null, mobile: null, total: 1200, active: true, status: "Paid", createdAt: null, year: 2020 },
  });
});

test("validateRows catches every rule", () => {
  const base = { legacyId: "1", firstName: "Al", lastName: null, email: "a@b.co", mobile: "5551234567", total: 1, active: true, status: "Paid", createdAt: "2020-01-01", year: 2015 };
  const rows = [
    { index: 0, data: base },
    { index: 1, data: { ...base, firstName: null, email: "bad", mobile: "123", total: 1e7, active: "maybe", status: "Payd", createdAt: "1850-01-01", year: 1800 } },
    { index: 2, data: { ...base, legacyId: "1", firstName: "Alexander", total: "x" } },
    { index: 3, data: { ...base, legacyId: "3", createdAt: "2021-02-30" } },
  ];
  const errs = validateRows(meta, rows, (r) => (r.lastName === "boom" ? [{ field: "lastName", message: "x", severity: "error" }] : []));
  const at = (row: number, field: string) => errs.find((e) => e.row === row && e.field === field);
  assert.equal(errs.filter((e) => e.row === 0).length, 0);
  for (const f of ["firstName", "email", "mobile", "total", "active", "status", "createdAt", "year"]) assert.ok(at(1, f), f);
  assert.match(at(1, "status")!.message, /did you mean "Paid"/);
  assert.match(at(2, "legacyId")!.message, /row 1/);
  assert.match(at(2, "firstName")!.message, /Too long/);
  assert.ok(at(2, "total"));
  assert.ok(at(3, "createdAt"), "impossible calendar date");
  assert.equal(summarizeErrors(errs).firstName.error, 2);
});

test("groupBy: no duplicate-id error, header mismatch warns", () => {
  const inv: EntityMeta = {
    ...meta,
    key: "invoices",
    legacyKey: "num",
    groupBy: "num",
    fields: [
      { key: "num", label: "Number", type: "string", description: "" },
      { key: "customer", label: "Customer", type: "string", description: "" },
      { key: "itemName", label: "Item", type: "string", description: "" },
    ],
  };
  const errs = validateRows(inv, [
    { index: 0, data: { num: "A", customer: "Bob", itemName: "Oil" } },
    { index: 1, data: { num: "A", customer: "Bob", itemName: "Filter" } },
    { index: 2, data: { num: "A", customer: "Rob", itemName: "Wipers" } },
  ]);
  assert.deepEqual(errs.map((e) => [e.row, e.field, e.severity]), [[2, "customer", "warning"]]);
});

test("validateRows is linear on 50k rows", () => {
  const rows = Array.from({ length: 50000 }, (_, i) => ({ index: i, data: { legacyId: String(i), firstName: "A", email: "a@b.co", total: i, year: 2010 } }));
  const t0 = Date.now();
  validateRows(meta, rows);
  assert.ok(Date.now() - t0 < 2000);
});

test("autoMap", () => {
  const m = autoMap(["Customer Name", "E-mail Address", "Cell #", "Amount", "Date Added", "Vehicle", "Status"], [...fields, { key: "make", label: "Make", type: "string", description: "" }, { key: "model", label: "Model", type: "string", description: "" }], [{ "Date Added": "1/1/2020" }]);
  const by = Object.fromEntries(m.map((x) => [x.field, x]));
  assert.deepEqual([by.firstName.source, by.firstName.transform], ["Customer Name", "first_name"]);
  assert.deepEqual([by.lastName.source, by.lastName.transform], ["Customer Name", "last_name"]);
  assert.deepEqual([by.email.source, by.email.transform], ["E-mail Address", "email"]);
  assert.deepEqual([by.mobile.source, by.mobile.transform], ["Cell #", "phone"]);
  assert.deepEqual([by.total.source, by.total.transform], ["Amount", "number"]);
  assert.deepEqual([by.createdAt.source, by.createdAt.transform], ["Date Added", "date"]);
  assert.deepEqual([by.year.source, by.make.transform, by.model.source], ["Vehicle", "vehicle_make", "Vehicle"]);
  assert.equal(by.status.source, "Status");
  assert.equal(by.legacyId.source, null);
  const m2 = autoMap(["First Name", "Last Name", "Name"], fields, []);
  assert.equal(m2.find((x) => x.field === "firstName")!.source, "First Name");
  assert.equal(m2.find((x) => x.field === "lastName")!.source, "Last Name");
  const tax = autoMap(["Tax", "Tax %"], [{ key: "taxRate", label: "Tax rate %", type: "decimal", description: "", aliases: ["tax %"] }, { key: "taxAmount", label: "Tax amount", type: "decimal", description: "", aliases: ["tax"] }]);
  assert.deepEqual(tax.map((x) => x.source), ["Tax %", "Tax"]);
});

test("csv parse + export", () => {
  const p = parseCsvText("﻿ Phone ,Phone,Name\n1,2, Bob \n,,\n");
  assert.deepEqual(p.headers, ["Phone", "Phone (2)", "Name"]);
  assert.deepEqual(p.rows, [{ Phone: "1", "Phone (2)": "2", Name: "Bob" }]);
  const out = toCsv([{ a: 1, b: "=SUM(A1)" }, { c: "x,y" }]);
  assert.equal(out, 'a,b,c\r\n1,"\'=SUM(A1)",\r\n,,"x,y"');
});
