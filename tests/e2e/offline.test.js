import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, phone, tid, setup, pastUndo, until } from "../support/browser.js";
import { startApp, startScript } from "../support/servers.js";
import { APP_VERSION } from "../../app/js/entry.js";

const APP_DIR = fileURLToPath(new URL("../../app/", import.meta.url));
let browser, app;
before(async () => { browser = await chromium.launch(); app = await startApp(); });
after(async () => { await browser.close(); await app.close(); });

function filesUnder(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesUnder(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).split(path.sep).join("/")]);
}
const swReady = (page) => page.evaluate(async () => { if (!("serviceWorker" in navigator) || !(await navigator.serviceWorker.getRegistration())) throw new Error("no service worker registered"); await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true })); });

test("opens, saves and keeps entries with no signal, then sends them once", async () => {
  const script = await startScript();
  const { context, page } = await phone(browser);
  try {
    await setup(page, app.url, script.url);
    await tid(page, "today-stop").first().waitFor();
    await swReady(page);

    await context.setOffline(true);
    await page.reload();
    await tid(page, "today-stop").first().waitFor();
    assert.match((await tid(page, "today-stop").allInnerTexts()).join("|"), /Liz.*Joey/s);

    for (const name of ["Liz", "Joey"]) {
      await tid(page, "today-stop").filter({ hasText: name }).click();
      await tid(page, "save").click();
      await pastUndo(page);
    }
    await until(async () => (await tid(page, "waiting-count").innerText()).includes("2 waiting"), "2 waiting");
    assert.equal(await tid(page, "error-banner").isVisible(), false, "no alarming error just for being offline");
    assert.equal(script.logRows().length, 0);

    await page.close();
    const again = await context.newPage();
    await again.goto(app.url);
    await until(async () => (await tid(again, "waiting-count").innerText()).includes("2 waiting"), "still 2 waiting after reopening");
    assert.equal((await again.getByTestId("today-stop").allInnerTexts()).filter((t) => /Logged/.test(t)).length, 2);

    await context.setOffline(false);
    await again.evaluate(() => window.dispatchEvent(new Event("online")));
    await until(() => script.logRows().length === 2, "2 rows in the workbook");
    await until(async () => (await tid(again, "waiting-count").innerText()).includes("All synced"), "all synced");
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(script.logRows().length, 2);
    assert.deepEqual(script.logRows().map((r) => r.client).sort(), ["Joey", "Liz"]);
  } finally { await context.close(); await script.close(); }
});

test("coming back to the app sends what is waiting", async () => {
  const script = await startScript();
  const { context, page } = await phone(browser);
  try {
    await setup(page, app.url, script.url);
    await tid(page, "today-stop").first().waitFor();
    script.setMode("down");
    await tid(page, "today-stop").first().click();
    await tid(page, "save").click();
    await pastUndo(page);
    await until(async () => (await tid(page, "waiting-count").innerText()).includes("1 waiting"), "1 waiting");
    script.setMode("ok");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await until(() => script.logRows().length === 1, "row sent on return");
  } finally { await context.close(); await script.close(); }
});

test("the offline file list covers every file in the app", () => {
  const sw = fs.readFileSync(path.join(APP_DIR, "sw.js"), "utf8");
  const listed = JSON.parse(sw.match(/const FILES = (\[[^\]]*\]);/s)[1]);
  const expected = filesUnder(APP_DIR).filter((f) => f !== "sw.js").map((f) => (f === "index.html" ? "./" : f)).sort();
  assert.deepEqual(listed.slice().sort(), expected);
  assert.ok(sw.includes(`"${APP_VERSION}"`), "sw.js carries the app version");
});

test("home screen settings", () => {
  const m = JSON.parse(fs.readFileSync(path.join(APP_DIR, "manifest.webmanifest"), "utf8"));
  assert.deepEqual([m.display, m.name, m.short_name, m.theme_color], ["standalone", "ZAVTEK Job Log", "Job Log", "#0F1C2E"]);
  for (const icon of m.icons) assert.ok(fs.existsSync(path.join(APP_DIR, icon.src)), icon.src);
  const html = fs.readFileSync(path.join(APP_DIR, "index.html"), "utf8");
  assert.match(html, /rel="manifest"/); assert.match(html, /apple-touch-icon/); assert.match(html, /apple-mobile-web-app-capable/);
});
