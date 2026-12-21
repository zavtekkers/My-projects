import { test } from "node:test";
import assert from "node:assert/strict";
import { LOG_COLUMNS, APP_VERSION, localDateISO, buildEntries, rowToArray } from "../../app/js/entry.js";
import { S } from "../support/fixtures.js";

const clients = [
  { name: "Liz", mowPrice: 60, fallPrice: 100, fallStart: "2027-11-01", minutes: 35 },
  { name: "Brooks", mowPrice: null, fallPrice: null, fallStart: "", minutes: null },
  { name: "Greg", mowPrice: 70, fallPrice: 105, fallStart: "", minutes: null },
];
const services = [
  { name: "Weekly visit", category: "Mowing", priceType: "client", price: null, hourlyRate: null },
  { name: "Weeding and general labor", category: "Labor", priceType: "hourly", price: null, hourlyRate: 60 },
  { name: "Monthly bed weed control", category: "Beds", priceType: "flat", price: 80, hourlyRate: null },
  { name: "Project / quote", category: "Project", priceType: "quote", price: null, hourlyRate: null },
];
let n = 0;
const ctx = (iso = "2027-06-07T15:00:00", settings = S) => ({ clients, services, settings, now: new Date(iso), newId: () => `id-${++n}` });
const form = (o) => ({ kind: "client", clientName: "", serviceName: "", dateISO: "", withDad: false, minutes: null,
  hours: null, dadHours: null, extra: null, materials: null, dadWork: null, note: "", ...o });

const allForms = () => [
  form({ clientName: "Liz", serviceName: "Weekly visit", withDad: true, minutes: 35 }),
  form({ clientName: "Liz", serviceName: "Weekly visit", withDad: true, minutes: null }),
  form({ clientName: "Brooks", serviceName: "Weekly visit" }),
  form({ clientName: "Greg", serviceName: "Project / quote", note: "sod quote" }),
  form({ clientName: "Greg", serviceName: "Monthly bed weed control", dadHours: 1 }),
  form({ clientName: "Greg", serviceName: "Weeding and general labor" }),
  form({ clientName: "Liz", serviceName: "Weekly visit", withDad: true, minutes: 35,
    extra: { serviceName: "Weeding and general labor", hours: 1.5, dadHours: 1.5 }, materials: { charge: 45, cost: 30, paidBy: "dad" } }),
  { ...form({}), kind: "dad_work", dadWork: { kind: "Mowing", hours: 4 } },
];

test("usual mow: one visit row", () => {
  const [r, ...rest] = buildEntries(form({ clientName: "Liz", serviceName: "Weekly visit", withDad: true, minutes: 35 }), ctx());
  assert.equal(rest.length, 0);
  assert.deepEqual([r.type, r.date, r.amount, r.dad_5050, r.dad_hourly, r.dad_amount, r.needs_pricing],
    ["visit", "2027-06-07", 60, 30, 29.42, 30, false]);
  assert.deepEqual(Object.keys(r), LOG_COLUMNS);
  assert.equal(r.app_version, APP_VERSION);
  assert.equal(r.statement_no, ""); assert.equal(r.void, "");
});
test("hourly method picks the hourly share, blank when minutes unknown", () => {
  const hourly = { ...S, mowMethod: "hourly" };
  assert.equal(buildEntries(form({ clientName: "Liz", serviceName: "Weekly visit", withDad: true, minutes: 35 }), ctx(undefined, hourly))[0].dad_amount, 29.42);
  const r = buildEntries(form({ clientName: "Liz", serviceName: "Weekly visit", withDad: true, minutes: null }), ctx(undefined, hourly))[0];
  assert.deepEqual([r.dad_hourly, r.dad_amount, r.dad_5050], ["", "", 30]);
});
test("fall price applies by date", () => {
  assert.equal(buildEntries(form({ clientName: "Liz", serviceName: "Weekly visit", dateISO: "2027-11-02" }), ctx())[0].amount, 100);
});
test("late evening is still today", () => {
  assert.equal(localDateISO(new Date(2027, 5, 7, 23, 30)), "2027-06-07");
  assert.equal(localDateISO(new Date(2027, 0, 1, 0, 5)), "2027-01-01");
});
test("client with no mow price needs pricing, no zero", () => {
  const [r] = buildEntries(form({ clientName: "Brooks", serviceName: "Weekly visit" }), ctx());
  assert.deepEqual([r.needs_pricing, r.amount, r.rate, r.dad_amount, r.dad_5050, r.dad_hourly], [true, "", "", "", "", ""]);
});
test("project is saved unpriced", () => {
  const [r] = buildEntries(form({ clientName: "Greg", serviceName: "Project / quote", note: "sod quote" }), ctx());
  assert.deepEqual([r.type, r.needs_pricing, r.amount, r.note], ["project", true, "", "sod quote"]);
});
test("flat service", () => {
  const [r] = buildEntries(form({ clientName: "Greg", serviceName: "Monthly bed weed control", dadHours: 1 }), ctx());
  assert.deepEqual([r.type, r.qty, r.rate, r.amount, r.dad_hours, r.dad_amount], ["flat", 1, 80, 80, 1, 40]);
});
test("hourly service with no hours needs pricing", () => {
  const [r] = buildEntries(form({ clientName: "Greg", serviceName: "Weeding and general labor" }), ctx());
  assert.deepEqual([r.type, r.needs_pricing, r.amount, r.rate], ["hourly", true, "", 60]);
});
test("extra hours and materials add rows on the same visit", () => {
  const rows = buildEntries(allForms()[6], ctx());
  assert.deepEqual(rows.map((r) => r.type), ["visit", "hourly", "materials"]);
  assert.equal(new Set(rows.map((r) => r.visit_id)).size, 1);
  assert.equal(new Set(rows.map((r) => r.id)).size, 3);
  assert.deepEqual([rows[1].qty, rows[1].amount, rows[1].dad_amount], [1.5, 90, 60]);
  assert.deepEqual([rows[2].amount, rows[2].materials_cost, rows[2].materials_paid_by, rows[2].dad_amount], [45, 30, "dad", 30]);
  assert.deepEqual(rows.map((r) => r.client), ["Liz", "Liz", "Liz"]);
});
test("materials paid by me owe dad nothing", () => {
  const rows = buildEntries(form({ clientName: "Liz", serviceName: "Weekly visit", materials: { charge: 45, cost: 30, paidBy: "me" } }), ctx());
  assert.equal(rows[1].dad_amount, 0);
});
test("note goes on the first row only", () => {
  const rows = buildEntries({ ...allForms()[6], note: "gate was locked" }, ctx());
  assert.deepEqual(rows.map((r) => r.note), ["gate was locked", "", ""]);
});
test("worked for dad", () => {
  const [r] = buildEntries(allForms()[7], ctx());
  assert.deepEqual([r.type, r.client, r.service, r.qty, r.rate, r.my_pay, r.amount], ["dad_work", "", "Mowing", 4, 35, 140, ""]);
});
test("no row contains NaN, null or undefined", () => {
  for (const f of allForms()) for (const r of buildEntries(f, ctx())) {
    const arr = rowToArray(r);
    assert.equal(arr.length, LOG_COLUMNS.length);
    for (const v of arr) assert.ok(v !== null && v !== undefined && !(typeof v === "number" && Number.isNaN(v)), JSON.stringify(r));
  }
});
test("unknown client name is kept as typed", () => {
  const [r] = buildEntries(form({ clientName: "Old Name", serviceName: "Monthly bed weed control" }), ctx());
  assert.deepEqual([r.client, r.amount], ["Old Name", 80]);
});
test("unknown client on a weekly visit needs pricing", () => {
  const [r] = buildEntries(form({ clientName: "Old Name", serviceName: "Weekly visit" }), ctx());
  assert.deepEqual([r.needs_pricing, r.amount], [true, ""]);
});
