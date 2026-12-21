// Talks to the helper script inside the workbook, and turns its reply into app data.
import { rowToArray } from "./entry.js";

export const DEFAULT_SETTINGS = {
  dadProjectRate: 40, dadEquipmentPct: 0.15, dadMowRate: 35, dadEquipmentOnMyLawns: true,
  myRateDadMowing: 35, myRateDadProjects: 40, wasteCostPerYard: 30, mowSplit: 0.5, mowMethod: "5050",
  signature: "Jonathan, ZAVTEK Landscape LLC",
};

const fail = (code) => Object.assign(new Error(code), { code });
const text = (v) => (v === null || v === undefined ? "" : String(v).trim());

/** "$60.00", "60" and 60 all become 60. Blank or unreadable becomes null. */
function money(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const cleaned = text(v).replace(/[$,\s]/g, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** 0.15, 15 and "15%" all become 0.15. */
function fraction(v, fallback) {
  const n = money(text(v).replace("%", ""));
  if (n === null || n < 0) return fallback;
  return n > 1 ? n / 100 : n;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function day(v) {
  const t = text(v).slice(0, 3).toLowerCase();
  return DAYS.find((d) => d.toLowerCase() === t) ?? "";
}

function parseSettings(raw = {}) {
  const D = DEFAULT_SETTINGS;
  const rate = (label, fallback) => { const n = money(raw[label]); return n === null || n < 0 ? fallback : n; };
  const equip = text(raw["Dad equipment on my lawns"]).toLowerCase();
  const method = text(raw["Mow method"]).toLowerCase();
  return {
    dadProjectRate: rate("Dad project rate", D.dadProjectRate),
    dadEquipmentPct: fraction(raw["Dad equipment fee"], D.dadEquipmentPct),
    dadMowRate: rate("Dad mow rate", D.dadMowRate),
    dadEquipmentOnMyLawns: equip === "" ? D.dadEquipmentOnMyLawns : ["yes", "y", "true"].includes(equip),
    myRateDadMowing: rate("My rate on dad's mowing", D.myRateDadMowing),
    myRateDadProjects: rate("My rate on dad's projects", D.myRateDadProjects),
    wasteCostPerYard: rate("Waste cost per yard", D.wasteCostPerYard),
    mowSplit: fraction(raw["Mow split"], D.mowSplit),
    mowMethod: method === "hourly" ? "hourly" : "5050",
    signature: text(raw["Signature"]) || D.signature,
  };
}

/** Turn the script's bootstrap reply into the shapes the app uses. */
export function parseBootstrap(raw) {
  const clients = (raw.clients || []).filter((c) => text(c["Client"]) !== "").map((c) => ({
    name: text(c["Client"]),
    docName: text(c["Name on Documents"]) || text(c["Client"]),
    code: text(c["Statement Code"]),
    address: text(c["Address"]),
    city: text(c["City"]),
    phone: text(c["Phone"]),
    email: text(c["Email"]),
    usualDay: day(c["Usual Day"]),
    mowPrice: money(c["Mow Price"]),
    fallPrice: money(c["Fall Price"]),
    fallStart: /^\d{4}-\d{2}-\d{2}$/.test(text(c["Fall Start"])) ? text(c["Fall Start"]) : "",
    minutes: money(c["Minutes per Visit"]),
    status: text(c["Status"]) || "Active",
    notes: text(c["Notes"]),
  }));
  const types = ["client", "flat", "hourly", "quote"];
  const services = (raw.services || []).filter((s) => text(s["Service"]) !== "").map((s) => ({
    name: text(s["Service"]),
    category: text(s["Category"]),
    priceType: types.includes(text(s["Price Type"]).toLowerCase()) ? text(s["Price Type"]).toLowerCase() : "quote",
    price: money(s["Standard Price"]),
    hourlyRate: money(s["Hourly Rate"]),
  }));
  return { clients, services, settings: parseSettings(raw.settings) };
}

/** A connection to the helper script. Every call rejects with err.code of bad_passcode, offline or bad_reply. */
export function makeApi({ url, passcode, fetchFn = (...a) => fetch(...a), timeoutMs = 30000 }) {
  async function call(payload) {
    let res;
    // Give up on a request that hangs, so one bad connection cannot block every later sync.
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    try {
      res = await fetchFn(url, {
        signal: abort.signal,
        method: "POST",
        // text/plain keeps this a "simple" request, which is all the script can answer.
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ passcode, ...payload }),
        redirect: "follow",
      });
    } catch {
      clearTimeout(timer);
      throw fail("offline");
    }
    let body;
    try { body = res.ok ? await res.text() : null; } catch { body = null; } finally { clearTimeout(timer); }
    if (body === null) throw fail(res.ok ? "offline" : "bad_reply");
    let data;
    try { data = JSON.parse(body); } catch { throw fail("bad_reply"); }
    if (!data || typeof data !== "object") throw fail("bad_reply");
    if (data.ok !== true) throw fail(data.error === "bad_passcode" ? "bad_passcode" : "bad_reply");
    return data;
  }
  return {
    async bootstrap() {
      const data = await call({ action: "bootstrap" });
      if (!Array.isArray(data.clients) || !Array.isArray(data.services)) throw fail("bad_reply");
      return parseBootstrap(data);
    },
    async append(rows) {
      const data = await call({ action: "append", rows: rows.map(rowToArray) });
      if (!Array.isArray(data.written) || !Array.isArray(data.duplicates)) throw fail("bad_reply");
      return { written: data.written.map(String), duplicates: data.duplicates.map(String) };
    },
  };
}
