import { test } from "node:test";
import assert from "node:assert/strict";
import { syncNow } from "../../app/js/sync.js";
import { LOG_COLUMNS } from "../../app/js/entry.js";

const mkRow = (id, i = 0) => { const r = {}; for (const c of LOG_COLUMNS) r[c] = ""; return { ...r, id, client: "Liz", created_at: `2027-06-07T10:${String(i).padStart(2, "0")}:00.000Z` }; };
function fakeStore(rows) {
  const s = { rows: rows.map((r) => ({ ...r, synced: false })),
    listWaiting: async () => s.rows.filter((r) => !r.synced),
    markSynced: async (ids) => { for (const r of s.rows) if (ids.includes(r.id)) r.synced = true; } };
  return s;
}
const err = (code) => Object.assign(new Error(code), { code });

test("written and duplicate IDs are both marked", async () => {
  const store = fakeStore([mkRow("a", 1), mkRow("b", 2), mkRow("c", 3)]);
  const api = { append: async () => ({ written: ["a", "b"], duplicates: ["c"] }) };
  assert.deepEqual(await syncNow({ store, api }), { sent: 3, waiting: 0, error: null });
});
test("an ID the script did not confirm stays waiting", async () => {
  const store = fakeStore([mkRow("a", 1), mkRow("b", 2), mkRow("c", 3)]);
  const api = { append: async () => ({ written: ["a", "b"], duplicates: [] }) };
  assert.deepEqual(await syncNow({ store, api }), { sent: 2, waiting: 1, error: null });
  assert.deepEqual(store.rows.map((r) => r.synced), [true, true, false]);
});
for (const code of ["bad_reply", "bad_passcode", "offline"]) {
  test(`${code} marks nothing and does not throw`, async () => {
    const store = fakeStore([mkRow("a")]);
    const api = { append: async () => { throw err(code); } };
    assert.deepEqual(await syncNow({ store, api }), { sent: 0, waiting: 1, error: code });
  });
}
test("120 rows go out oldest first as 50, 50, 20", async () => {
  const rows = Array.from({ length: 120 }, (_, i) => mkRow(`r${i}`, 0)).map((r, i) => ({ ...r, created_at: new Date(Date.UTC(2027, 5, 7, 10, 0, i)).toISOString() }));
  const store = fakeStore(rows.slice().reverse());
  const sizes = []; let first;
  const api = { append: async (batch) => { sizes.push(batch.length); first ??= batch[0].id; return { written: batch.map((r) => r.id), duplicates: [] }; } };
  assert.deepEqual(await syncNow({ store, api }), { sent: 120, waiting: 0, error: null });
  assert.deepEqual(sizes, [50, 50, 20]);
  assert.equal(first, "r0");
});
test("a failed batch stops the run and keeps the rest", async () => {
  const store = fakeStore(Array.from({ length: 70 }, (_, i) => mkRow(`r${i}`, i % 60)));
  let calls = 0;
  const api = { append: async (batch) => { if (++calls === 2) throw err("offline"); return { written: batch.map((r) => r.id), duplicates: [] }; } };
  assert.deepEqual(await syncNow({ store, api }), { sent: 50, waiting: 20, error: "offline" });
});
test("a row for a client no longer in the list is sent unchanged", async () => {
  const store = fakeStore([{ ...mkRow("a"), client: "Old Name" }]);
  let sent;
  const api = { append: async (batch) => { sent = batch; return { written: ["a"], duplicates: [] }; } };
  await syncNow({ store, api });
  assert.equal(sent[0].client, "Old Name");
  assert.equal("synced" in sent[0], false);
});
test("nothing waiting makes no request", async () => {
  let calls = 0;
  assert.deepEqual(await syncNow({ store: fakeStore([]), api: { append: async () => { calls++; } } }), { sent: 0, waiting: 0, error: null });
  assert.equal(calls, 0);
});
test("two syncs started together send each row once", async () => {
  const store = fakeStore([mkRow("a")]);
  let calls = 0;
  const api = { append: async (batch) => { calls++; await new Promise((r) => setTimeout(r, 10)); return { written: batch.map((r) => r.id), duplicates: [] }; } };
  await Promise.all([syncNow({ store, api }), syncNow({ store, api })]);
  assert.equal(calls, 1);
});
test("rows saved together keep the order they were built in", async () => {
  const same = "2027-06-07T10:00:00.000Z";
  const store = fakeStore([{ ...mkRow("zz"), created_at: same, seq: 0 }, { ...mkRow("aa"), created_at: same, seq: 1 }, { ...mkRow("mm"), created_at: same, seq: 2 }].reverse());
  let sent;
  const api = { append: async (batch) => { sent = batch.map((r) => r.id); return { written: sent, duplicates: [] }; } };
  await syncNow({ store, api });
  assert.deepEqual(sent, ["zz", "aa", "mm"]);
});
test("a row added while a sync is running is sent by the sync that joined it", async () => {
  const store = fakeStore([mkRow("a", 1)]);
  const sent = [];
  const api = { append: async (batch) => { await new Promise((r) => setTimeout(r, 20)); sent.push(...batch.map((r) => r.id)); return { written: batch.map((r) => r.id), duplicates: [] }; } };
  const first = syncNow({ store, api });
  store.rows.push({ ...mkRow("b", 2), synced: false });
  const second = syncNow({ store, api });
  await Promise.all([first, second]);
  assert.deepEqual(sent, ["a", "b"]);
  assert.equal((await second).waiting, 0);
});
