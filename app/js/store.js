// Phone storage (IndexedDB). Entries are written here before anything is sent.
const DB_NAME = "zavtek-joblog";
const DB_VERSION = 1;

const done = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
const finished = (tx) => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });

export async function openStore() {
  const open = indexedDB.open(DB_NAME, DB_VERSION);
  open.onupgradeneeded = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains("rows")) db.createObjectStore("rows", { keyPath: "id" });
    if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
  };
  const db = await done(open);

  const allRows = async () => done(db.transaction("rows").objectStore("rows").getAll());
  async function update(ids, change) {
    const tx = db.transaction("rows", "readwrite");
    const os = tx.objectStore("rows");
    for (const id of ids) {
      const row = await done(os.get(id));
      if (!row) continue;
      const next = change(row);
      if (next === null) os.delete(id); else os.put(next);
    }
    await finished(tx);
  }
  const kvGet = (key) => done(db.transaction("kv").objectStore("kv").get(key));
  async function kvSet(key, value) {
    const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").put(value, key);
    await finished(tx);
  }

  return {
    /** Store new rows. held rows are not sent until released (the Undo window). */
    async addRows(rows, { held = false } = {}) {
      const tx = db.transaction("rows", "readwrite");
      rows.forEach((r, seq) => tx.objectStore("rows").put({ ...r, synced: false, held, seq })); // seq keeps one visit's rows in order
      await finished(tx);
    },
    listAll: allRows,
    async listWaiting() { return (await allRows()).filter((r) => !r.synced && !r.held); },
    async countWaiting() { return (await allRows()).filter((r) => !r.synced).length; },
    async listRecent(limit) {
      return (await allRows()).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || (a.seq ?? 0) - (b.seq ?? 0)).slice(0, limit);
    },
    markSynced: (ids) => update(ids, (r) => ({ ...r, synced: true, held: false })),
    releaseHeld: (ids) => update(ids, (r) => ({ ...r, held: false })),
    async releaseAllHeld() { await update((await allRows()).filter((r) => r.held).map((r) => r.id), (r) => ({ ...r, held: false })); },
    /** Undo: removes rows only while they are still held and unsent. */
    removeHeld: (ids) => update(ids, (r) => (r.held && !r.synced ? null : r)),
    saveCache: (data) => kvSet("cache", data),
    loadCache: () => kvGet("cache"),
    getDevice: () => kvGet("device"),
    setDevice: (device) => kvSet("device", device),
    getPref: (key) => kvGet(`pref:${key}`),
    setPref: (key, value) => kvSet(`pref:${key}`, value),
  };
}
