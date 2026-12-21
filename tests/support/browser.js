// Shared helpers for the browser tests.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
export const { chromium, devices } = require("playwright");

export const MONDAY_10AM = "2027-06-07T10:00:00-05:00"; // a Monday in Chicago

/** A phone-size page with a fixed starting clock. */
export async function phone(browser, { time = MONDAY_10AM, device = "iPhone 14", viewport } = {}) {
  const context = await browser.newContext({ ...devices[device], ...(viewport ? { viewport } : {}), timezoneId: "America/Chicago", locale: "en-US" });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  await page.clock.install({ time: new Date(time) });
  page.on("pageerror", (e) => { throw e; });
  return { context, page };
}

export const tid = (page, id) => page.getByTestId(id);

export async function setup(page, appUrl, scriptUrl, passcode = "garden42") {
  await page.goto(appUrl);
  await tid(page, "setup-url").fill(scriptUrl);
  await tid(page, "setup-passcode").fill(passcode);
  await tid(page, "setup-save").click();
}

/** Skip past the Undo window so held entries are released and sent. */
export async function pastUndo(page) {
  await page.getByTestId("saved-banner").waitFor(); // the save has finished and the Undo timer is running
  await page.clock.fastForward(7000);
}

export async function until(fn, message, ms = 5000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail(`timed out: ${message}`);
}

const DASHES = /[\u2013\u2014]/;
export async function assertNoDashes(page, where) {
  const text = await page.evaluate(() => document.body.innerText + " " + [...document.querySelectorAll("[placeholder],[aria-label],[title]")]
    .map((e) => [e.getAttribute("placeholder"), e.getAttribute("aria-label"), e.getAttribute("title")].join(" ")).join(" "));
  assert.equal(DASHES.test(text), false, `dash found on ${where}`);
}
export async function assertNoSideScroll(page, where) {
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  assert.equal(sw, cw, `sideways scrolling on ${where}`);
}
