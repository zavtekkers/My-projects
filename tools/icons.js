// Draws the home screen icons. Run once: node tools/icons.js
import { chromium } from "../tests/support/browser.js";
const out = new URL("../app/icons/", import.meta.url).pathname;
const browser = await chromium.launch();
for (const size of [180, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0;width:${size}px;height:${size}px;background:#0F1C2E;display:flex;align-items:center;justify-content:center;border-bottom:${Math.round(size * 0.06)}px solid #C9A646;box-sizing:border-box">
    <div style="font:800 ${Math.round(size * 0.62)}px Helvetica,Arial,sans-serif;color:#C9A646;line-height:1">Z</div></body>`);
  await page.screenshot({ path: `${out}icon-${size}.png` });
  await page.close();
}
await browser.close();
