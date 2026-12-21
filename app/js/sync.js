// Sends waiting entries to the workbook and marks the ones it confirms.
import { LOG_COLUMNS } from "./entry.js";

const BATCH = 50;
const running = new WeakMap(); // one sync at a time per store

async function run({ store, api }) {
  const waiting = (await store.listWaiting()).slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || (a.seq ?? 0) - (b.seq ?? 0));
  let sent = 0;
  let error = null;
  for (let i = 0; i < waiting.length; i += BATCH) {
    const batch = waiting.slice(i, i + BATCH).map((r) => Object.fromEntries(LOG_COLUMNS.map((c) => [c, r[c]])));
    try {
      const reply = await api.append(batch);
      const confirmed = new Set([...reply.written, ...reply.duplicates]);
      const ids = batch.map((r) => r.id).filter((id) => confirmed.has(id));
      if (ids.length) await store.markSynced(ids);
      sent += ids.length;
    } catch (e) {
      error = e && e.code ? e.code : "bad_reply";
      break;
    }
  }
  return { sent, waiting: waiting.length - sent, error };
}

/**
 * Never throws. Returns { sent, waiting, error }.
 * A call made while a sync is running waits for it, then runs again,
 * so rows saved in the meantime are not left behind.
 */
export function syncNow({ store, api }) {
  if (running.has(store)) return running.get(store).then(() => syncNow({ store, api }));
  const p = run({ store, api }).catch(() => ({ sent: 0, waiting: -1, error: "bad_reply" })).finally(() => running.delete(store));
  running.set(store, p);
  return p;
}
