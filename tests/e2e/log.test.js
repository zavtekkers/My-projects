import { test, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { chromium, phone, tid, setup, pastUndo, until, assertNoDashes, assertNoSideScroll } from "../support/browser.js";
import { startApp, startScript } from "../support/servers.js";

let browser, app, script, context, page;
before(async () => { browser = await chromium.launch(); app = await startApp(); });
after(async () => { await browser.close(); await app.close(); });
beforeEach(async () => { script = await startScript(); ({ context, page } = await phone(browser)); });
afterEach(async () => { await context.close(); await script.close(); });

const rows = () => script.logRows();
const rowsAre = (n) => until(() => rows().length === n, `${n} rows in the workbook (have ${rows().length})`);
const texts = (id) => tid(page, id).allInnerTexts();

test("setup, then two taps log a mow", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().waitFor();
  assert.match((await texts("today-stop"))[0], /Liz/);
  assert.match((await texts("today-stop"))[0], /\$60/);
  await tid(page, "today-stop").first().click();
  await tid(page, "save").click();
  await tid(page, "saved-banner").waitFor();
  await pastUndo(page);
  await rowsAre(1);
  const r = rows()[0];
  assert.deepEqual([r.client, r.type, r.date, r.amount, r.dad_5050, r.minutes_on_lawn], ["Liz", "visit", "2027-06-07", 60, 0, ""]);
  await until(async () => (await tid(page, "waiting-count").innerText()).includes("All synced"), "header says all synced");
  assert.match((await texts("recent-row"))[0], /In workbook/);
});

test("with dad switched on records his share and is remembered", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await tid(page, "with-dad").click();
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(1);
  assert.deepEqual([rows()[0].with_dad, rows()[0].dad_5050, rows()[0].dad_hourly, rows()[0].dad_amount], [true, 30, 29.42, 30]);
  await page.getByText("Joey").first().click();
  assert.equal(await tid(page, "with-dad").getAttribute("aria-pressed"), "true");
});

test("double tap on save stores one visit", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await tid(page, "save").dblclick({ delay: 30 }).catch(() => {});
  await pastUndo(page);
  await rowsAre(1);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(rows().length, 1);
  assert.equal((await texts("recent-row")).length, 1);
});

test("a logged stop is checked off and sorts last", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await tid(page, "save").click();
  await tid(page, "saved-banner").waitFor();
  const stops = await texts("today-stop");
  assert.match(stops[0], /Joey/);
  assert.match(stops[1], /Liz/);
  assert.equal(await tid(page, "today-stop").nth(1).getAttribute("data-done"), "true");
});

test("projects-only client through search: save waits for a service", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "client-search").fill("bro");
  await page.getByTestId("search-result").filter({ hasText: "Brooks" }).click();
  assert.equal(await tid(page, "save").isDisabled(), true);
  await tid(page, "service-chip").filter({ hasText: "Project" }).click();
  assert.equal(await tid(page, "save").isDisabled(), false);
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(1);
  assert.deepEqual([rows()[0].client, rows()[0].type, rows()[0].needs_pricing, rows()[0].amount], ["Brooks", "project", true, ""]);
  assert.match((await texts("recent-row"))[0], /Needs pricing/);
});

test("extra hours plus materials make three rows on one visit", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await tid(page, "with-dad").click();
  await tid(page, "add-extra").click();
  await tid(page, "extra-hours").fill("1.5");
  await tid(page, "extra-dad-hours").fill("1.5");
  await tid(page, "add-materials").click();
  await tid(page, "mat-charge").fill("45");
  await tid(page, "mat-cost").fill("30");
  await tid(page, "mat-paid-dad").click();
  await tid(page, "add-note").click();
  await tid(page, "note").fill("Gate code 4411");
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(3);
  const r = rows();
  assert.deepEqual(r.map((x) => x.type), ["visit", "hourly", "materials"]);
  assert.equal(new Set(r.map((x) => x.visit_id)).size, 1);
  assert.deepEqual([r[1].amount, r[1].dad_amount, r[2].amount, r[2].dad_amount, r[0].note], [90, 60, 45, 30, "Gate code 4411"]);
});

test("worked for dad", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "dad-work").click();
  await tid(page, "dad-kind-mowing").click();
  await tid(page, "dad-hours-worked").fill("4");
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(1);
  assert.deepEqual([rows()[0].type, rows()[0].client, rows()[0].qty, rows()[0].my_pay], ["dad_work", "", 4, 140]);
});

test("a workbook that answers with a sign-in page leaves entries waiting", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().waitFor();
  script.setMode("html");
  await tid(page, "today-stop").first().click();
  await tid(page, "save").click();
  await pastUndo(page);
  await until(async () => (await tid(page, "waiting-count").innerText()).includes("1 waiting"), "1 waiting");
  await tid(page, "error-banner").waitFor();
  assert.match(await tid(page, "error-banner").innerText(), /safe on this phone/);
  assert.match((await texts("recent-row"))[0], /Waiting/);
  assert.equal(rows().length, 0);
  const settings = await tid(page, "open-settings").boundingBox();
  assert.ok(settings.x + settings.width <= 390, "Settings button fits on screen while entries are waiting");
  script.setMode("ok");
  await tid(page, "sync-now").click();
  await rowsAre(1);
  await until(async () => (await tid(page, "waiting-count").innerText()).includes("All synced"), "all synced");
  assert.equal(await tid(page, "error-banner").isVisible(), false);
});

test("wrong passcode at setup says so and stays on setup", async () => {
  await setup(page, app.url, script.url, "wrong-code");
  await tid(page, "error-banner").waitFor();
  assert.match(await tid(page, "error-banner").innerText(), /Wrong passcode/);
  assert.equal(await tid(page, "setup-save").isVisible(), true);
});

test("undo within the window removes the entry everywhere", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await tid(page, "save").click();
  await tid(page, "saved-banner").waitFor();
  await page.clock.fastForward(1500); // Undo ignores taps in the first second, so a double tap on Save cannot hit it
  await tid(page, "undo").click();
  await page.clock.fastForward(7000);
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(rows().length, 0);
  assert.equal((await texts("recent-row")).length, 0);
  assert.equal(await tid(page, "today-stop").first().getAttribute("data-done"), "false");
});

test("an entry is not sent before the undo window closes", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await tid(page, "save").click();
  await tid(page, "saved-banner").waitFor();
  await page.clock.fastForward(3000);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(rows().length, 0);
  await page.clock.fastForward(4000);
  await rowsAre(1);
});

test("rain day: an unvisited client shows under still to do, until logged", async () => {
  await context.close();
  ({ context, page } = await phone(browser, { time: "2027-06-10T10:00:00-05:00" })); // Thursday
  await setup(page, app.url, script.url);
  await tid(page, "week-stop").first().waitFor();
  assert.equal((await texts("today-stop")).length, 0);
  const week = (await texts("week-stop")).join("|");
  assert.match(week, /Liz/); assert.match(week, /Greg/); assert.match(week, /Joey/);
  assert.doesNotMatch(week, /Ashish|Brooks/);
  await tid(page, "week-stop").filter({ hasText: "Greg" }).click();
  await tid(page, "save").click();
  await tid(page, "saved-banner").waitFor();
  assert.doesNotMatch((await texts("week-stop")).join("|"), /Greg/);
});

test("yesterday writes yesterday's date, and a future date is refused", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await tid(page, "date-yesterday").click();
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(1);
  assert.equal(rows()[0].date, "2027-06-06");
  await tid(page, "today-stop").first().click();
  await tid(page, "date-pick").fill("2027-06-09");
  assert.equal(await tid(page, "save").isDisabled(), true);
  assert.equal(await tid(page, "date-today").getAttribute("aria-pressed"), "false");
  await tid(page, "date-warning").waitFor();
  await tid(page, "date-pick").fill("2027-06-05");
  assert.equal(await tid(page, "save").isDisabled(), false);
  assert.equal(await tid(page, "date-warning").isVisible(), false);
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(2);
  assert.equal(rows()[1].date, "2027-06-05");
});

test("a second visit on the same date asks first", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(1);
  await page.getByTestId("today-stop").filter({ hasText: "Liz" }).click();
  await tid(page, "save").click();
  await tid(page, "confirm-duplicate").waitFor();
  assert.match(await page.getByTestId("duplicate-dialog").innerText(), /Liz already has a visit on this date/);
  await new Promise((r) => setTimeout(r, 200));
  await tid(page, "cancel-duplicate").click();
  await tid(page, "save").click();
  await tid(page, "confirm-duplicate").click();
  await pastUndo(page);
  await rowsAre(2);
});

test("fall price shows and saves from the fall start date", async () => {
  await context.close();
  ({ context, page } = await phone(browser, { time: "2027-11-01T10:00:00-05:00" })); // a Monday
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().waitFor();
  assert.match((await texts("today-stop"))[0], /\$100/);
  await tid(page, "today-stop").first().click();
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(1);
  assert.equal(rows()[0].amount, 100);
});

test("no dashes, no sideways scroll, save reachable with everything open", async () => {
  await context.close();
  ({ context, page } = await phone(browser, { viewport: { width: 390, height: 664 } }));
  await page.goto(app.url);
  await assertNoDashes(page, "setup"); await assertNoSideScroll(page, "setup");
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().waitFor();
  await assertNoDashes(page, "log"); await assertNoSideScroll(page, "log");
  await tid(page, "today-stop").first().click();
  await tid(page, "add-extra").click(); await tid(page, "add-materials").click(); await tid(page, "add-note").click();
  await assertNoDashes(page, "card"); await assertNoSideScroll(page, "card");
  const box = await tid(page, "save").boundingBox();
  assert.ok(box.y >= 0 && box.y + box.height <= 664, "save button is on screen");
  assert.ok(box.height >= 56, "save button is at least 56 px tall");
  await tid(page, "back").click();
  await tid(page, "dad-work").click();
  await assertNoDashes(page, "dad work"); await assertNoSideScroll(page, "dad work");
});

test("on an iPad the client card opens beside the list", async () => {
  await context.close();
  ({ context, page } = await phone(browser, { device: "iPad (gen 7)" }));
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  assert.equal(await tid(page, "client-card").isVisible(), true);
  assert.equal(await tid(page, "today-stop").first().isVisible(), true);
});

test("two fast taps on the right side of Save keep the entry", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  const box = await tid(page, "save").boundingBox();
  const x = box.x + box.width - 50, y = box.y + box.height / 2;
  await page.touchscreen.tap(x, y);
  await new Promise((r) => setTimeout(r, 250));
  await page.touchscreen.tap(x, y);
  await new Promise((r) => setTimeout(r, 250));
  await page.touchscreen.tap(x, y - 10);
  await pastUndo(page);
  await rowsAre(1);
  assert.equal((await texts("recent-row")).length, 1);
});

test("a phone without randomUUID still saves", async () => {
  await page.addInitScript(() => { crypto.randomUUID = undefined; });
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(1);
  assert.match(rows()[0].id, /^[0-9a-f-]{36}$/);
});

test("if the phone refuses to store an entry it says so and Save works again", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await page.evaluate(() => { window.__put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function () { throw new Error("disk full"); }; });
  await tid(page, "save").click();
  await tid(page, "error-banner").waitFor();
  assert.match(await tid(page, "error-banner").innerText(), /Not saved/);
  assert.equal(await tid(page, "save").isDisabled(), false);
  await page.evaluate(() => { IDBObjectStore.prototype.put = window.__put; });
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(1);
  assert.equal(await tid(page, "error-banner").isVisible(), false);
});

test("typing in search is not interrupted when a sync finishes", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await tid(page, "save").click();
  await tid(page, "saved-banner").waitFor();
  await tid(page, "client-search").click();
  await page.keyboard.type("Gr");
  await page.clock.fastForward(7000);
  await rowsAre(1);
  await until(async () => (await tid(page, "waiting-count").innerText()).includes("All synced"), "all synced");
  await page.keyboard.type("eg");
  assert.equal(await tid(page, "client-search").inputValue(), "Greg");
  assert.match((await texts("search-result")).join("|"), /Greg/);
});

test("a card left open past midnight saves the new day's date", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await page.clock.fastForward("24:00:00");
  await tid(page, "save").click();
  await pastUndo(page);
  await rowsAre(1);
  assert.equal(rows()[0].date, "2027-06-08");
});

test("a workbook that suddenly sends no clients does not wipe the list on the phone", async () => {
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().waitFor();
  script.sheet.tabs.Clients.length = 1; // only the header row is left
  await page.reload();
  await tid(page, "error-banner").waitFor();
  assert.match(await tid(page, "error-banner").innerText(), /no clients/i);
  assert.equal((await texts("today-stop")).length, 2);
  await page.reload();
  await tid(page, "today-stop").first().waitFor();
});
