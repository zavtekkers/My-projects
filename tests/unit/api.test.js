import { test } from "node:test";
import assert from "node:assert/strict";
import { makeApi, parseBootstrap } from "../../app/js/api.js";
import { loadScript, makeFakeSheet, seededTabs } from "../support/fake-sheet.js";
import { S } from "../support/fixtures.js";

const reply = (body, status = 200) => async () => ({ ok: status >= 200 && status < 300, status, text: async () => body });
const api = (fetchFn) => makeApi({ url: "https://script.example/exec", passcode: "garden42", fetchFn });
const code = async (p) => { try { await p; return "resolved"; } catch (e) { return e.code; } };

test("an HTML reply is a bad reply", async () => assert.equal(await code(api(reply("<html>Sign in</html>")).bootstrap()), "bad_reply"));
test("wrong passcode is reported as such", async () =>
  assert.equal(await code(api(reply('{"ok":false,"error":"bad_passcode"}')).bootstrap()), "bad_passcode"));
test("any other refusal is a bad reply", async () =>
  assert.equal(await code(api(reply('{"ok":false,"error":"server_error"}')).append([])), "bad_reply"));
test("no connection is offline", async () =>
  assert.equal(await code(api(async () => { throw new TypeError("Load failed"); }).bootstrap()), "offline"));
test("HTTP 500 is a bad reply", async () => assert.equal(await code(api(reply('{"ok":true}', 500)).bootstrap()), "bad_reply"));
test("an append reply without ID lists is a bad reply", async () =>
  assert.equal(await code(api(reply('{"ok":true}')).append([])), "bad_reply"));
test("the request is a plain-text POST carrying the passcode", async () => {
  let seen;
  await api(async (url, init) => { seen = { url, init }; return reply('{"ok":true,"written":[],"duplicates":[]}')(); }).append([]);
  assert.equal(seen.url, "https://script.example/exec");
  assert.equal(seen.init.method, "POST");
  assert.match(seen.init.headers["Content-Type"], /^text\/plain/);
  assert.deepEqual(JSON.parse(seen.init.body), { passcode: "garden42", action: "append", rows: [] });
});

const script = loadScript();
const raw = () => JSON.parse(JSON.stringify(script.handle({ passcode: "garden42", action: "bootstrap" }, makeFakeSheet(seededTabs(script)))));

test("parseBootstrap maps the workbook to app data", () => {
  const d = parseBootstrap(raw());
  assert.deepEqual(d.clients[0], { name: "Liz", docName: "Liz", code: "LZ", address: "666 Barberry Rd", city: "Highland Park IL",
    phone: "(773) 818-0405", email: "", usualDay: "Mon", mowPrice: 60, fallPrice: 100, fallStart: "2027-11-01", minutes: 35,
    status: "Active", notes: "Fall leaf rate $100 from Nov 1." });
  assert.deepEqual(d.services[1], { name: "Monthly bed weed control", category: "Beds", priceType: "flat", price: 80, hourlyRate: null });
  assert.deepEqual(d.settings, { ...S, signature: "Jonathan, ZAVTEK Landscape LLC" });
});
test("prices typed as $60.00, 60 or \"60\" all become 60; blanks become null", () => {
  const r = raw();
  r.clients[0]["Mow Price"] = "60";
  const d = parseBootstrap(r);
  assert.equal(d.clients[0].mowPrice, 60);
  assert.equal(d.clients.find((c) => c.name === "Joey").mowPrice, 60);
  assert.equal(d.clients.find((c) => c.name === "Greg").mowPrice, 70);
  const brooks = d.clients.find((c) => c.name === "Brooks");
  assert.deepEqual([brooks.mowPrice, brooks.fallPrice, brooks.minutes, brooks.fallStart, brooks.usualDay], [null, null, null, "", ""]);
});
test("usual day accepts full names and any case", () => {
  const r = raw(); r.clients[0]["Usual Day"] = "monday"; r.clients[1]["Usual Day"] = " Tuesday ";
  const d = parseBootstrap(r);
  assert.deepEqual([d.clients[0].usualDay, d.clients[1].usualDay], ["Mon", "Tue"]);
});
test("a missing or unreadable setting falls back to the seed value", () => {
  const r = raw(); delete r.settings["Dad mow rate"]; r.settings["Mow split"] = "half"; r.settings["Dad equipment on my lawns"] = "no"; r.settings["Mow method"] = "Hourly";
  const d = parseBootstrap(r);
  assert.deepEqual([d.settings.dadMowRate, d.settings.mowSplit, d.settings.dadEquipmentOnMyLawns, d.settings.mowMethod], [35, 0.5, false, "hourly"]);
});
test("percent typed as 15 or 15% is read as 0.15", () => {
  const r = raw(); r.settings["Dad equipment fee"] = "15%"; r.settings["Mow split"] = 50;
  const d = parseBootstrap(r);
  assert.deepEqual([d.settings.dadEquipmentPct, d.settings.mowSplit], [0.15, 0.5]);
});
test("rows with no client name are ignored", () => {
  const r = raw(); r.clients.push({ Client: "", Notes: "stray note" });
  assert.equal(parseBootstrap(r).clients.length, 5);
});
test("a request that hangs is given up on and counted as offline", async () => {
  let signal;
  const hang = (url, init) => new Promise((_, reject) => { signal = init.signal; if (signal) signal.addEventListener("abort", () => reject(new Error("aborted"))); });
  const slow = makeApi({ url: "https://script.example/exec", passcode: "x", fetchFn: hang, timeoutMs: 30 });
  const result = await Promise.race([code(slow.bootstrap()), new Promise((r) => setTimeout(() => r("still hanging"), 500))]);
  assert.equal(result, "offline");
  assert.equal(signal.aborted, true);
});
