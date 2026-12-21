import { test } from "node:test";
import assert from "node:assert/strict";
import { loadScript, makeFakeSheet, seededTabs } from "../support/fake-sheet.js";
import { LOG_COLUMNS } from "../../app/js/entry.js";

const script = loadScript();
const plain = (v) => JSON.parse(JSON.stringify(v));
const fresh = () => makeFakeSheet(seededTabs(script));
const row = (id) => { const r = LOG_COLUMNS.map(() => ""); r[0] = id; r[5] = "Liz"; return r; };
const ask = (io, req) => plain(script.handle({ passcode: "garden42", ...req }, io));

test("script column list equals the app's", () => assert.deepEqual(plain(script.LOG_COLUMNS), LOG_COLUMNS));

test("bootstrap returns keyed objects and drops blank rows", () => {
  const r = ask(fresh(), { action: "bootstrap" });
  assert.equal(r.ok, true);
  assert.deepEqual(r.clients.map((c) => c.Client), ["Liz", "Greg", "Joey", "Brooks", "Ashish"]);
  assert.equal(r.clients[0]["Mow Price"], 60);
  assert.equal(r.clients[0]["Fall Start"], "2027-11-01");
  assert.equal(r.services.length, 4);
  assert.equal(r.settings["Dad mow rate"], 35);
});
test("bootstrap turns date cells into yyyy-MM-dd text", () => {
  const io = fresh();
  io.tabs.Clients[1][10] = new Date("2027-11-01T12:00:00Z");
  assert.equal(ask(io, { action: "bootstrap" }).clients[0]["Fall Start"], "2027-11-01");
});
test("append writes new rows", () => {
  const io = fresh();
  const r = ask(io, { action: "append", rows: [row("a"), row("b")] });
  assert.deepEqual(r, { ok: true, written: ["a", "b"], duplicates: [] });
  assert.equal(io.tabs.Log.length, 3);
  assert.equal(io.locks, 1);
});
test("sending the same rows twice writes them once", () => {
  const io = fresh();
  ask(io, { action: "append", rows: [row("a"), row("b")] });
  const r = ask(io, { action: "append", rows: [row("a"), row("b"), row("c")] });
  assert.deepEqual(r, { ok: true, written: ["c"], duplicates: ["a", "b"] });
  assert.equal(io.tabs.Log.length, 4);
});
test("an ID repeated inside one request is written once", () => {
  const io = fresh();
  const r = ask(io, { action: "append", rows: [row("a"), row("a")] });
  assert.deepEqual(r, { ok: true, written: ["a"], duplicates: ["a"] });
  assert.equal(io.tabs.Log.length, 2);
});
test("wrong or missing passcode writes nothing", () => {
  const io = fresh();
  assert.deepEqual(plain(script.handle({ passcode: "nope", action: "append", rows: [row("a")] }, io)), { ok: false, error: "bad_passcode" });
  assert.deepEqual(plain(script.handle({ action: "bootstrap" }, io)), { ok: false, error: "bad_passcode" });
  assert.equal(io.tabs.Log.length, 1);
});
test("an empty stored passcode refuses everything", () => {
  const io = makeFakeSheet(seededTabs(script), "");
  assert.deepEqual(plain(script.handle({ passcode: "", action: "bootstrap" }, io)), { ok: false, error: "bad_passcode" });
});
test("a row of the wrong length refuses the whole request", () => {
  const io = fresh();
  const r = ask(io, { action: "append", rows: [row("a"), ["short"]] });
  assert.deepEqual(r, { ok: false, error: "bad_request" });
  assert.equal(io.tabs.Log.length, 1);
});
test("a row with no ID, an unknown action, and a missing body are refused", () => {
  const io = fresh();
  assert.equal(ask(io, { action: "append", rows: [row("")] }).error, "bad_request");
  assert.equal(ask(io, { action: "erase" }).error, "bad_request");
  assert.equal(ask(io, { action: "append" }).error, "bad_request");
  assert.equal(plain(script.handle(null, io)).error, "bad_request");
});
test("setup on an empty workbook creates four tabs with exact headers", () => {
  const io = makeFakeSheet({});
  script.setupWith(io);
  assert.deepEqual(Object.keys(io.tabs).sort(), ["Clients", "Log", "Services", "Settings"]);
  assert.deepEqual(plain(io.tabs.Log), [LOG_COLUMNS]);
  assert.deepEqual(plain(io.tabs.Clients[0]), ["Client", "Name on Documents", "Statement Code", "Address", "City", "Phone", "Email",
    "Usual Day", "Mow Price", "Fall Price", "Fall Start", "Minutes per Visit", "Status", "Opening Balance", "Notes"]);
  assert.deepEqual(plain(io.tabs.Services[0]), ["Service", "Category", "Price Type", "Standard Price", "Hourly Rate"]);
  assert.deepEqual(plain(io.tabs.Settings[0]), ["Setting", "Value"]);
});
test("setup on a workbook with data changes nothing", () => {
  const io = fresh();
  const before = plain(io.tabs);
  script.setupWith(io);
  assert.deepEqual(plain(io.tabs), before);
});
test("text that would turn into a formula is stored as plain text", () => {
  const io = fresh();
  const r1 = row("a"); r1[20] = "+2 bags mulch"; r1[5] = "=Liz"; r1[9] = -25;
  const r2 = row("b"); r2[20] = "Gate code 4411"; r2[6] = "@home visit"; r2[20 - 14] = "@home visit";
  ask(io, { action: "append", rows: [r1, r2] });
  assert.deepEqual([io.tabs.Log[1][20], io.tabs.Log[1][5], io.tabs.Log[1][9]], ["'+2 bags mulch", "'=Liz", -25]);
  assert.deepEqual([io.tabs.Log[2][20], io.tabs.Log[2][6]], ["Gate code 4411", "'@home visit"]);
  assert.equal(io.tabs.Log[1][0], "a");
});
