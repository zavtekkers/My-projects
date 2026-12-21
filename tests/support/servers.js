// Local stand-ins used by the browser tests: a file server for app/, and a
// "workbook" server that runs the real script/Code.gs against a fake sheet.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadScript, makeFakeSheet, seededTabs } from "./fake-sheet.js";

const APP_DIR = fileURLToPath(new URL("../../app/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png",
  ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml" };

function listen(server) {
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
}
function closer(server) {
  return () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(() => resolve()); });
}

export async function startApp() {
  const server = http.createServer((req, res) => {
    let rel = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.join(APP_DIR, rel);
    if (!file.startsWith(APP_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(fs.readFileSync(file));
  });
  const port = await listen(server);
  return { url: `http://127.0.0.1:${port}/`, close: closer(server) };
}

export async function startScript({ passcode = "garden42", tabs } = {}) {
  const script = loadScript();
  const sheet = makeFakeSheet(tabs || seededTabs(script), passcode);
  let mode = "ok";
  const state = { requests: 0 };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      state.requests++;
      if (mode === "down") { req.socket.destroy(); return; }
      if (mode === "html") { res.writeHead(200, { "Content-Type": "text/html", "Access-Control-Allow-Origin": "*" }); res.end("<html><body>Sign in to continue</body></html>"); return; }
      let out;
      try { out = script.handle(JSON.parse(body), sheet); } catch { out = { ok: false, error: "bad_request" }; }
      res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
      res.end(JSON.stringify(out));
    });
  });
  const port = await listen(server);
  return { url: `http://127.0.0.1:${port}/exec`, sheet, state, setMode: (m) => { mode = m; }, close: closer(server),
    /** Log rows as objects, without the header. */
    logRows: () => sheet.tabs.Log.slice(1).map((r) => Object.fromEntries(sheet.tabs.Log[0].map((h, i) => [h, r[i]]))) };
}
