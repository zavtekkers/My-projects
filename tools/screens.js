// Takes screenshots of the app against the stand-in workbook, for review.
// Run: node tools/screens.js
import { chromium, phone, tid, setup, pastUndo } from "../tests/support/browser.js";
import { startApp, startScript } from "../tests/support/servers.js";

const out = new URL("../docs/screens/", import.meta.url).pathname;
const browser = await chromium.launch();
const app = await startApp();
const script = await startScript();

async function shots(device, prefix) {
  const { context, page } = await phone(browser, { device });
  await setup(page, app.url, script.url);
  await tid(page, "today-stop").first().click();
  await page.screenshot({ path: `${out}${prefix}-2-client-card.png` });
  await tid(page, "with-dad").click();
  await tid(page, "save").click();
  await page.screenshot({ path: `${out}${prefix}-3-saved.png` });
  await pastUndo(page);
  await page.getByText("All synced").waitFor();
  await page.screenshot({ path: `${out}${prefix}-1-log.png`, fullPage: true });
  await page.getByTestId("today-stop").filter({ hasText: "Joey" }).click();
  await tid(page, "add-note").click(); await tid(page, "add-extra").click(); await tid(page, "add-materials").click();
  await page.screenshot({ path: `${out}${prefix}-4-card-everything-open.png`, fullPage: true });
  if (prefix === "phone") {
    await tid(page, "back").click();
    await tid(page, "dad-work").click();
    await page.screenshot({ path: `${out}${prefix}-5-worked-for-dad.png` });
  }
  await context.close();
}
await shots("iPhone 14", "phone");
await shots("iPad (gen 7)", "ipad");
await browser.close(); await app.close(); await script.close();
