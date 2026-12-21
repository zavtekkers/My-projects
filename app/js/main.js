// Wires the screens to phone storage and to the workbook.
import { openStore } from "./store.js";
import { makeApi } from "./api.js";
import { syncNow } from "./sync.js";
import { buildEntries, localDateISO } from "./entry.js";
import { renderHeader, renderAlerts, renderSetup, renderList, renderCard, renderToast, renderDialog } from "./ui.js";

const UNDO_MS = 6000;
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MESSAGES = {
  bad_passcode: "Wrong passcode. Check it in Settings.",
  bad_reply: "Could not reach the workbook. Your entries are safe on this phone and will send later.",
};
const $ = (id) => document.getElementById(id);

const s = {
  view: "loading", data: null, device: null, rows: [], recent: [], waiting: 0,
  today: "", yesterday: "", weekday: "", weekStart: "", weekEnd: "",
  form: null, client: null, search: "", banner: null, dup: false, error: null,
  syncing: false, offline: false, saving: false, busy: false, canSave: false, withDadPref: false,
};
let store;
let api = null;
let undoTimer = null;

/* ---------- Dates ---------- */

function shift(d, days) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + days); return x; }
function refreshDates() {
  const now = new Date();
  s.today = localDateISO(now);
  s.yesterday = localDateISO(shift(now, -1));
  s.weekday = DAY[now.getDay()];
  const sinceMonday = (now.getDay() + 6) % 7;
  s.weekStart = localDateISO(shift(now, -sinceMonday));
  s.weekEnd = localDateISO(shift(now, 6 - sinceMonday));
}

/* ---------- Drawing ---------- */

async function refreshRows() {
  s.rows = await store.listAll();
  s.recent = s.rows.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || (a.seq ?? 0) - (b.seq ?? 0)).slice(0, 20);
  s.waiting = s.rows.filter((r) => !r.synced).length;
}
function validDate(iso) { return /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso <= s.today; }
function computeCanSave() {
  const f = s.form;
  if (!f) return false;
  if (!validDate(f.dateISO)) return false;
  if (f.kind === "dad_work") return Number(f.dadWork.hours) > 0;
  return !!f.serviceName;
}
function drawChrome() { renderHeader($("hdr"), s, on); renderAlerts($("alerts"), s); renderToast($("toast"), s, on); renderDialog($("dialog"), s, on); }
function drawList() { if (s.view === "setup") renderSetup($("list"), s, on); else renderList($("list"), s, on); }
function drawCard() { s.canSave = computeCanSave(); renderCard($("card"), s, on); }
function drawSaveOnly() {
  s.canSave = computeCanSave();
  const btn = document.querySelector('[data-testid="save"]');
  if (btn) btn.disabled = !s.canSave || s.saving;
}
function draw() {
  refreshDates();
  $("panes").dataset.view = s.view;
  drawChrome(); drawList(); drawCard();
}
/** Redraw after background work without disturbing a form someone is typing in. */
function drawBackground() {
  refreshDates();
  drawChrome();
  if (s.view === "log") drawList();
}

/* ---------- Workbook ---------- */

async function sync() {
  if (!api) return;
  s.syncing = true; drawChrome();
  const result = await syncNow({ store, api });
  s.syncing = false;
  s.offline = result.error === "offline";
  s.error = MESSAGES[result.error] || null;
  await refreshRows();
  drawBackground();
}
async function refreshWorkbookData() {
  if (!api) return;
  try {
    s.data = await api.bootstrap();
    await store.saveCache(s.data);
    if (s.form && s.form.kind === "client") s.client = s.data.clients.find((c) => c.name === s.form.clientName) || s.client;
    drawBackground();
  } catch (e) {
    if (e.code === "bad_passcode") { s.error = MESSAGES.bad_passcode; drawChrome(); }
  }
}

/* ---------- Saving ---------- */

async function closeUndoWindow() {
  if (!s.banner) return;
  clearTimeout(undoTimer);
  const ids = s.banner.ids;
  s.banner = null;
  await store.releaseHeld(ids);
  drawChrome();
}
const numOrNull = (v) => (v === "" || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));

function formForBuilder() {
  const f = s.form;
  if (f.kind === "dad_work") return { ...f, dadWork: { kind: f.dadWork.kind, hours: Number(f.dadWork.hours) } };
  const extraHours = numOrNull(f.extra.hours);
  const charge = numOrNull(f.materials.charge);
  const cost = numOrNull(f.materials.cost);
  return {
    ...f,
    minutes: f.withDad ? numOrNull(f.minutes) : null,
    hours: numOrNull(f.hours),
    dadHours: f.withDad ? numOrNull(f.dadHours) : null,
    extra: f.extraOpen && extraHours ? { serviceName: f.extra.serviceName, hours: extraHours, dadHours: f.withDad ? numOrNull(f.extra.dadHours) : null } : null,
    materials: f.matOpen && (charge !== null || cost !== null) ? { charge, cost, paidBy: f.materials.paidBy } : null,
    note: f.noteOpen || f.kind === "dad_work" ? f.note.trim() : "",
  };
}

async function save({ confirmed = false } = {}) {
  if (s.saving || !computeCanSave()) return;
  s.saving = true; drawSaveOnly();
  try {
    await closeUndoWindow();
    const rows = buildEntries(formForBuilder(), { ...s.data, now: new Date(), newId: () => crypto.randomUUID() });
    const first = rows[0];
    if (!confirmed && first.type === "visit" && s.rows.some((r) => r.type === "visit" && r.client === first.client && r.date === first.date)) {
      s.dup = true; s.saving = false; drawChrome(); drawSaveOnly();
      return;
    }
    await store.addRows(rows, { held: true });
    await refreshRows();
    const who = first.type === "dad_work" ? "Work for dad" : first.client;
    s.banner = { ids: rows.map((r) => r.id), text: `Saved: ${who}` };
    s.form = null; s.client = null; s.dup = false; s.view = "log"; s.search = "";
    undoTimer = setTimeout(async () => { await closeUndoWindow(); sync(); }, UNDO_MS);
  } finally {
    s.saving = false;
  }
  draw();
  window.scrollTo(0, 0);
}

/* ---------- Taps ---------- */

function baseForm() {
  return { dateISO: s.today, withDad: s.withDadPref, minutes: "", hours: "", dadHours: "", note: "", noteOpen: false,
    extraOpen: false, extra: { serviceName: s.data.services.find((x) => x.priceType === "hourly")?.name || "", hours: "", dadHours: "" },
    matOpen: false, materials: { charge: "", cost: "", paidBy: "me" }, dadWork: null };
}
const on = {
  syncNow: () => sync(),
  openSettings: () => { s.view = "setup"; s.form = null; draw(); },
  back: () => { s.view = s.data ? "log" : "setup"; s.form = null; s.client = null; s.dup = false; draw(); },
  search: (q) => { s.search = q; },
  openClient(name) {
    refreshDates();
    const c = s.data.clients.find((x) => x.name === name);
    const hasPrice = c && (c.mowPrice !== null || c.fallPrice !== null);
    s.client = c;
    s.form = { ...baseForm(), kind: "client", clientName: name, minutes: c?.minutes ?? "",
      serviceName: hasPrice ? (s.data.services.find((x) => x.priceType === "client")?.name || "") : "" };
    s.view = "card"; s.dup = false;
    draw();
    if (matchMedia("(max-width: 767px)").matches) window.scrollTo(0, 0);
  },
  openDadWork() {
    refreshDates();
    s.client = null;
    s.form = { ...baseForm(), kind: "dad_work", clientName: "", serviceName: "", dadWork: { kind: "Mowing", hours: "" } };
    s.view = "dadwork"; draw(); window.scrollTo(0, 0);
  },
  setService: (name) => { s.form.serviceName = name; drawCard(); },
  setDate: (iso, { quiet = false } = {}) => { s.form.dateISO = iso; if (quiet) drawSaveOnly(); else drawCard(); },
  toggleDad: () => { s.form.withDad = !s.form.withDad; s.withDadPref = s.form.withDad; store.setPref("withDad", s.withDadPref); drawCard(); },
  toggleSection: (key) => { s.form[key] = !s.form[key]; drawCard(); },
  setField: (key, value) => { s.form[key] = value; drawSaveOnly(); },
  setExtra: (key, value, redraw) => { s.form.extra[key] = value; if (redraw) drawCard(); },
  setMaterials: (key, value, redraw) => { s.form.materials[key] = value; if (redraw) drawCard(); },
  setDadWork: (key, value, redraw) => { s.form.dadWork[key] = value; if (redraw) drawCard(); else drawSaveOnly(); },
  save: () => save(),
  confirmDuplicate: () => { s.dup = false; drawChrome(); save({ confirmed: true }); },
  cancelDuplicate: () => { s.dup = false; drawChrome(); },
  async undo() {
    if (!s.banner) return;
    clearTimeout(undoTimer);
    const ids = s.banner.ids;
    s.banner = null;
    await store.removeHeld(ids);
    await refreshRows();
    draw();
  },
  async saveSetup(url, passcode) {
    url = url.trim(); passcode = passcode.trim();
    const local = /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url);
    if (!/^https:\/\//.test(url) && !local) { s.error = "That web address should start with https://"; drawChrome(); return; }
    if (!passcode) { s.error = "Type the passcode you set in the workbook."; drawChrome(); return; }
    s.busy = true; s.error = null; draw();
    const candidate = makeApi({ url, passcode });
    try {
      s.data = await candidate.bootstrap();
      api = candidate;
      s.device = { url, passcode };
      await store.setDevice(s.device);
      await store.saveCache(s.data);
      s.view = "log";
    } catch (e) {
      s.error = e.code === "bad_passcode" ? "Wrong passcode. Type the one you set in the workbook."
        : e.code === "offline" ? "No signal, or the web address is wrong. Check both and try again."
        : "That web address did not answer like the workbook. Copy it again from the setup guide.";
    }
    s.busy = false; draw();
    if (s.view === "log") sync();
  },
};

/* ---------- Start ---------- */

async function start() {
  refreshDates();
  store = await openStore();
  s.device = (await store.getDevice()) || null;
  s.data = (await store.loadCache()) || null;
  s.withDadPref = !!(await store.getPref("withDad"));
  await store.releaseAllHeld(); // anything saved just before the app was closed
  await refreshRows();
  if (s.device) api = makeApi(s.device);
  s.view = s.device && s.data ? "log" : "setup";
  draw();
  if (api) { await sync(); refreshWorkbookData(); }
}

/* ---------- Coming back, and working with no signal ---------- */

async function comeBack() {
  if (!api) return;
  await sync();
  refreshWorkbookData();
}
window.addEventListener("online", comeBack);
window.addEventListener("offline", () => { s.offline = true; drawChrome(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") comeBack(); });
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
// Ask the phone not to clear this app's storage when space runs low.
navigator.storage?.persist?.().catch(() => {});

export const _app = { state: s, sync, refreshWorkbookData, draw: drawBackground };
start();
