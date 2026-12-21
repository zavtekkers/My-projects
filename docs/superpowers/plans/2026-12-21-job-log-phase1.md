# ZAVTEK Job Log, Phase 1 (the log) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A home-screen iPhone web app where Jonathan logs a visit in two taps, online or offline, and each entry lands as a row in a new Google Sheets workbook with dad's share recorded.

**Architecture:** A static web app (no framework, no build step) saves entries to phone storage first, then posts them to a thin Google Apps Script attached to the workbook. The script only reads three tabs and appends rows to a Log tab, skipping IDs it has already written. All money math runs in the app and is stored as numbers.

**Tech Stack:** HTML, CSS, JavaScript ES modules. IndexedDB. Service worker. Google Apps Script. Tests: `node:test` for units, the preinstalled `playwright` library (not `@playwright/test`) driven from `node:test` for the browser. No npm dependencies.

**Spec:** `docs/superpowers/specs/2026-12-21-job-log-design.md`. Phase 1 section defines scope. Read "Money rules" and "Rules settled after review" before starting.

## Global Constraints

- No em dash (U+2014) or en dash (U+2013) in any text the app displays or writes to the sheet.
- No npm dependencies. `package.json` has scripts only. Do not run `playwright install`.
- The app never writes into a formula cell. It only appends rows to the `Log` tab.
- An entry is marked synced only when the script's reply lists its ID in `written` or `duplicates`.
- Entries are never deleted from the sheet by the app, and never from the phone once sent. The only removal is Undo within 6 seconds of saving, before sending.
- Dates are the phone's local calendar date as `YYYY-MM-DD`. Never derive a date from UTC.
- Money is rounded to 2 decimals with `round2`. A blank is the empty string `""`, never `0`, `NaN` or `null`, when written to a row.
- The script URL and passcode are entered on the phone and never committed.
- Settings seed values: dad project rate 40, dad equipment fee 0.15, dad mow rate 35, dad equipment on my lawns Yes, my rate on dad's mowing 35, my rate on dad's projects 40, waste cost per yard 30, mow split 0.5, mow method `5050`.
- Colors: navy `#0F1C2E`, gold `#C9A646`, defined once as CSS variables in `app/styles.css`.
- Every commit message ends with the two attribution lines used in this repository's existing commits.

## Review Focus

1. Save tapped twice quickly: exactly one visit is stored and one row reaches the sheet. (Task 5)
2. The script replies with something that is not the expected JSON (a Google sign-in page, an error page, `{ok:false}`): entries stay "waiting", nothing is marked synced, and a wrong passcode shows a clear message. (Task 4)
3. An entry saved at 11:30 pm Chicago time is dated today, not tomorrow. (Task 2)
4. A client with no mow price (status "Projects only") is logged with the weekly visit service: the row is saved as needs pricing with blank amounts, never `$0` or `NaN`. (Task 2)
5. A client is renamed or removed in the workbook while entries for the old name are still waiting on the phone: they still sync, carrying the name they were saved with. (Task 4)

---

## File Structure

| File | Responsibility |
|---|---|
| `package.json` | Test scripts only |
| `app/index.html` | Page shell |
| `app/styles.css` | All styling, color variables |
| `app/manifest.webmanifest`, `app/icons/` | Home-screen install |
| `app/sw.js` | Stores the app's files for offline opening |
| `app/js/money.js` | Pure money rules |
| `app/js/entry.js` | Turns a filled form into Log rows; owns `LOG_COLUMNS` |
| `app/js/api.js` | Talks to the script; turns its reply into app data |
| `app/js/sync.js` | Sends waiting entries, marks them synced |
| `app/js/store.js` | IndexedDB: entries, cached workbook data, device settings |
| `app/js/ui.js` | Renders screens from data |
| `app/js/main.js` | Wires everything together |
| `script/Code.gs` | Google Apps Script helper |
| `tests/support/fake-sheet.js` | In-memory stand-in for the workbook |
| `tests/support/servers.js` | Static server for `app/` and a script server that runs `Code.gs` against the fake sheet |
| `tests/unit/*.test.js`, `tests/e2e/*.test.js` | Tests |
| `docs/setup-guide.md` | Plain-words setup steps for Jonathan |
| `netlify.toml` | Publish folder is `app` |

## Shared data shapes

```js
// Client: from the Clients tab
{ name, docName, code, address, city, phone, email, usualDay,   // usualDay: "Mon".."Sun" or ""
  mowPrice, fallPrice, fallStart,                               // numbers or null; fallStart "YYYY-MM-DD" or ""
  minutes, status, notes }                                      // minutes number or null
// Service: from the Services tab
{ name, category, priceType, price, hourlyRate }                // priceType: "client" | "flat" | "hourly" | "quote"
// Settings
{ dadProjectRate, dadEquipmentPct, dadMowRate, dadEquipmentOnMyLawns, // boolean
  myRateDadMowing, myRateDadProjects, wasteCostPerYard, mowSplit, mowMethod } // mowMethod "5050" | "hourly"
```

`LOG_COLUMNS` (exact order, also the header row of the Log tab):

```
id, visit_id, created_at, date, type, client, service, qty, rate, amount,
with_dad, minutes_on_lawn, dad_hours, dad_5050, dad_hourly, dad_amount,
materials_cost, materials_paid_by, my_pay, needs_pricing, note,
statement_no, void, app_version
```

`type` is one of `visit`, `hourly`, `flat`, `project`, `materials`, `dad_work`. One Save can produce several rows sharing a `visit_id` (the visit, an extra-hours row, a materials row). `statement_no` and `void` are always written blank in Phase 1.

---

### Task 1: Money rules

**Files:**
- Create: `package.json`, `app/js/money.js`
- Test: `tests/unit/money.test.js`

**Interfaces:**
- Produces:
  - `round2(n: number): number`
  - `visitPrice(client: Client, dateISO: string): number | null`
  - `dadMowShares({ price, withDad, minutes, settings }): { fifty: number, hourly: number | null }`
  - `dadHourlyShare(dadHours: number | null, settings): number`
  - `myPayFromDad(kind: "Mowing" | "Project", hours: number, settings): number`

- [ ] **Step 1: Create `package.json`** with `"type": "module"`, `"private": true`, and scripts `"test:unit": "node --test tests/unit"`, `"test:e2e": "node --test tests/e2e"`, `"test": "node --test tests/unit tests/e2e"`.

- [ ] **Step 2: Write the failing tests** in `tests/unit/money.test.js`, using `S` = the Settings seed values:

```js
const liz = { mowPrice: 60, fallPrice: 100, fallStart: "2027-11-01" };
test("regular price before fall start", () => assert.equal(visitPrice(liz, "2027-10-31"), 60));
test("fall price on fall start",        () => assert.equal(visitPrice(liz, "2027-11-01"), 100));
test("blank fall start means Oct 1",    () => assert.equal(visitPrice({ mowPrice: 60, fallPrice: 100, fallStart: "" }, "2027-10-01"), 100));
test("fall start uses the entry's year",() => assert.equal(visitPrice({ mowPrice: 60, fallPrice: 100, fallStart: "" }, "2028-04-12"), 60));
test("no fall price keeps regular",     () => assert.equal(visitPrice({ mowPrice: 50, fallPrice: null, fallStart: "" }, "2027-11-15"), 50));
test("no mow price gives null",         () => assert.equal(visitPrice({ mowPrice: null, fallPrice: null, fallStart: "" }, "2027-05-01"), null));

test("50/50 and hourly with dad's equipment", () =>
  assert.deepEqual(dadMowShares({ price: 60, withDad: true, minutes: 30, settings: S }), { fifty: 30, hourly: 26.5 }));
test("hourly without dad's equipment", () =>
  assert.deepEqual(dadMowShares({ price: 60, withDad: true, minutes: 30, settings: { ...S, dadEquipmentOnMyLawns: false } }), { fifty: 30, hourly: 17.5 }));
test("no minutes means hourly unknown", () =>
  assert.deepEqual(dadMowShares({ price: 75, withDad: true, minutes: null, settings: S }), { fifty: 37.5, hourly: null }));
test("without dad both are zero", () =>
  assert.deepEqual(dadMowShares({ price: 60, withDad: false, minutes: 30, settings: S }), { fifty: 0, hourly: 0 }));
test("rounds to cents", () =>
  assert.equal(dadMowShares({ price: 70, withDad: true, minutes: 25, settings: S }).hourly, 25.08)); // 14.5833 + 10.5

test("dad hourly share", () => { assert.equal(dadHourlyShare(1.5, S), 60); assert.equal(dadHourlyShare(null, S), 0); });
test("my pay from dad", () => { assert.equal(myPayFromDad("Mowing", 4, S), 140); assert.equal(myPayFromDad("Project", 4, S), 160); });
```

- [ ] **Step 3: Run `npm run test:unit`.** Expected: FAIL, module not found.
- [ ] **Step 4: Implement the five functions in `app/js/money.js`.** Fall start default is October 1 of the year in `dateISO`. Compare dates as strings.
- [ ] **Step 5: Run `npm run test:unit`.** Expected: all pass.
- [ ] **Step 6: Commit** `package.json app/js/money.js tests/unit/money.test.js`, message "Add money rules".

---

### Task 2: Entry builder

**Files:**
- Create: `app/js/entry.js`
- Test: `tests/unit/entry.test.js`

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces:
  - `LOG_COLUMNS: string[]` (the list above)
  - `APP_VERSION: string` (`"1.0.0"`)
  - `localDateISO(d: Date): string`
  - `buildEntries(form, ctx): Row[]` where `Row` is an object with every `LOG_COLUMNS` key.
  - `rowToArray(row: Row): Array<string | number | boolean>` in `LOG_COLUMNS` order.

`form`:
```js
{ kind: "client" | "dad_work",
  clientName, serviceName,           // kind "client"
  dateISO,                           // "" means today from ctx.now
  withDad: boolean, minutes: number | null,
  hours: number | null,              // for an hourly service
  dadHours: number | null,           // for hourly and flat services
  extra: { serviceName, hours, dadHours } | null,
  materials: { charge, cost, paidBy: "me" | "dad" } | null,
  dadWork: { kind: "Mowing" | "Project", hours } | null,
  note: string }
```
`ctx`: `{ clients: Client[], services: Service[], settings: Settings, now: Date, newId: () => string }`.

Row rules:
- `visit` (service `priceType` "client"): `qty` 1, `rate` and `amount` = `visitPrice`. `dad_5050` and `dad_hourly` from `dadMowShares`. `dad_amount` is `dad_5050` when `mowMethod` is `"5050"`, else `dad_hourly`. A `null` hourly is written `""`. If `visitPrice` is `null`: `needs_pricing` true and `rate`, `amount`, `dad_5050`, `dad_hourly`, `dad_amount` all `""`.
- `hourly`: `qty` hours, `rate` the service's `hourlyRate`, `amount` their product. `dad_amount` = `dadHourlyShare(dadHours)`.
- `flat`: `qty` 1, `rate` and `amount` the service's `price`. `dad_amount` = `dadHourlyShare(dadHours)`.
- `project` (service `priceType` "quote"): `needs_pricing` true, money cells `""`.
- `extra` adds a second row of type `hourly`. `materials` adds a row of type `materials` with `amount` = charge, `materials_cost`, `materials_paid_by`, and `dad_amount` = cost when paid by dad, else 0.
- `dad_work`: `client` `""`, `service` = the kind, `qty` hours, `rate` from Settings, `my_pay` = `myPayFromDad`, `amount` `""`.
- All rows from one Save share `visit_id`, `date`, `created_at` (ISO timestamp of `ctx.now`) and `client`. The note goes on the first row only. `client` is the name string from the form, not a lookup result.

- [ ] **Step 1: Write the failing tests:**

```js
test("usual mow: one visit row", () => {
  const [r, ...rest] = buildEntries(form({ clientName: "Liz", serviceName: "Weekly visit", withDad: true, minutes: 35 }), ctx("2027-06-07T15:00:00"));
  assert.equal(rest.length, 0);
  assert.deepEqual([r.type, r.date, r.amount, r.dad_5050, r.dad_hourly, r.dad_amount, r.needs_pricing],
                   ["visit", "2027-06-07", 60, 30, 29.42, 30, false]);
  assert.deepEqual(Object.keys(r), LOG_COLUMNS);
});
test("late evening is still today", () => {
  const d = new Date(2027, 5, 7, 23, 30); // local time
  assert.equal(localDateISO(d), "2027-06-07");
});
test("client with no mow price needs pricing, no zero", () => {
  const [r] = buildEntries(form({ clientName: "Brooks", serviceName: "Weekly visit" }), ctx());
  assert.deepEqual([r.needs_pricing, r.amount, r.rate, r.dad_amount], [true, "", "", ""]);
});
test("project is saved unpriced", () => {
  const [r] = buildEntries(form({ clientName: "Greg", serviceName: "Project / quote" }), ctx());
  assert.deepEqual([r.type, r.needs_pricing, r.amount], ["project", true, ""]);
});
test("extra hours and materials add rows on the same visit", () => {
  const rows = buildEntries(form({ clientName: "Liz", serviceName: "Weekly visit", withDad: true, minutes: 35,
    extra: { serviceName: "Weeding and general labor", hours: 1.5, dadHours: 1.5 },
    materials: { charge: 45, cost: 30, paidBy: "dad" } }), ctx());
  assert.deepEqual(rows.map(r => r.type), ["visit", "hourly", "materials"]);
  assert.equal(new Set(rows.map(r => r.visit_id)).size, 1);
  assert.equal(new Set(rows.map(r => r.id)).size, 3);
  assert.deepEqual([rows[1].amount, rows[1].dad_amount], [90, 60]);
  assert.deepEqual([rows[2].amount, rows[2].dad_amount], [45, 30]);
});
test("worked for dad", () => {
  const [r] = buildEntries({ ...form({}), kind: "dad_work", dadWork: { kind: "Mowing", hours: 4 } }, ctx());
  assert.deepEqual([r.type, r.client, r.qty, r.rate, r.my_pay, r.amount], ["dad_work", "", 4, 35, 140, ""]);
});
test("no row contains NaN, null or undefined", () => { /* run every form above, check every cell */ });
test("unknown client name is kept as typed", () => { /* clientName "Old Name" not in ctx.clients, flat service: row.client === "Old Name" */ });
```

Test fixtures: Liz (mow 60, fall 100, fall start 2027-11-01), Brooks (no prices), Greg (mow 70). Services: "Weekly visit" (client), "Weeding and general labor" (hourly, 60), "Monthly bed weed control" (flat, 80), "Project / quote" (quote).

- [ ] **Step 2: Run `npm run test:unit`.** Expected: FAIL.
- [ ] **Step 3: Implement `app/js/entry.js`.**
- [ ] **Step 4: Run `npm run test:unit`.** Expected: all pass.
- [ ] **Step 5: Commit**, message "Add entry builder".

---

### Task 3: Helper script and the fake workbook

**Files:**
- Create: `script/Code.gs`, `tests/support/fake-sheet.js`
- Test: `tests/unit/script.test.js`

**Interfaces:**
- Consumes: `LOG_COLUMNS` (copied into `Code.gs` as a literal, with a unit test asserting the two lists are equal).
- Produces, in `Code.gs`:
  - `handle(req, io): object`, pure, no Google globals. `io` = `{ getPasscode(): string, readTab(name): any[][], appendRows(name, rows: any[][]): void, ensureTab(name, header: string[]): void, withLock(fn): any }`.
  - `doPost(e)`: parses `e.postData.contents`, calls `handle` with the real `io`, returns JSON via `ContentService`.
  - `setup()`: run once by hand; creates any missing tab with its header row. Never changes an existing tab.
  - `setPasscode()`: run once by hand; reads a value from a prompt and stores it in script properties.
- Produces, in `tests/support/fake-sheet.js`: `makeFakeSheet(tabs?): io & { tabs }` and `loadScript(): { handle, setup, TAB_HEADERS }` which loads `script/Code.gs` with `node:vm`.

Protocol (request body is JSON sent as `text/plain`, so the browser sends no preflight):
- `{ passcode, action: "bootstrap" }` gives `{ ok: true, clients: object[], services: object[], settings: object }`. Rows become objects keyed by the exact header text. Blank rows are dropped. Date cells are returned as `"yyyy-MM-dd"` strings.
- `{ passcode, action: "append", rows: any[][] }` gives `{ ok: true, written: string[], duplicates: string[] }`. Runs inside `withLock`. Reads the `id` column of Log once, appends only rows whose ID is absent, and also skips an ID repeated inside the same request.
- Wrong or missing passcode: `{ ok: false, error: "bad_passcode" }`. Unknown action: `{ ok: false, error: "bad_request" }`. A row whose length is not `LOG_COLUMNS.length`: the whole request is refused with `bad_request` and nothing is written. An empty stored passcode refuses everything.

Tab headers (exact):
- Clients: `Client, Name on Documents, Statement Code, Address, City, Phone, Email, Usual Day, Mow Price, Fall Price, Fall Start, Minutes per Visit, Status, Opening Balance, Notes`
- Services: `Service, Category, Price Type, Standard Price, Hourly Rate`
- Settings: `Setting, Value`
- Log: `LOG_COLUMNS`

- [ ] **Step 1: Write `tests/support/fake-sheet.js`** (in-memory tabs, `withLock` just calls the function).
- [ ] **Step 2: Write the failing tests:** bootstrap returns keyed objects and drops blank rows; append writes new rows; sending the same rows twice leaves the Log unchanged and reports them under `duplicates`; a duplicated ID inside one request is written once; wrong passcode writes nothing; empty stored passcode refuses; wrong row length writes nothing; `setup()` on an empty workbook creates four tabs with the exact headers; `setup()` on a workbook with data changes nothing; the script's column list equals `LOG_COLUMNS`.
- [ ] **Step 3: Run `npm run test:unit`.** Expected: FAIL.
- [ ] **Step 4: Implement `script/Code.gs`.** Real `io` uses `SpreadsheetApp.getActive()`, `PropertiesService.getScriptProperties()` and `LockService.getScriptLock()` with a 20 second wait.
- [ ] **Step 5: Run `npm run test:unit`.** Expected: all pass.
- [ ] **Step 6: Commit**, message "Add workbook helper script".

---

### Task 4: Talking to the script, and sync

**Files:**
- Create: `app/js/api.js`, `app/js/sync.js`
- Test: `tests/unit/api.test.js`, `tests/unit/sync.test.js`

**Interfaces:**
- Consumes: `rowToArray` (Task 2); the protocol (Task 3).
- Produces:
  - `makeApi({ url, passcode, fetchFn }): { bootstrap(): Promise<{clients, services, settings}>, append(rows: Row[]): Promise<{written: string[], duplicates: string[]}> }`. Both reject with an `Error` whose `code` is `"bad_passcode"`, `"offline"` or `"bad_reply"`.
  - `parseBootstrap(raw): { clients: Client[], services: Service[], settings: Settings }`. Maps header text to the shapes above. `"$60.00"`, `60` and `"60"` all become `60`. Blank becomes `null` for numbers, `""` for text. `Dad equipment on my lawns` accepts Yes/No in any case.
  - `syncNow({ store, api }): Promise<{ sent: number, waiting: number, error: string | null }>`. Sends waiting rows oldest first in batches of 50, marks only IDs returned in `written` or `duplicates`, stops at the first failed batch. Never throws.
- Requires from the store (Task 5 implements, tests use a fake): `listWaiting(): Promise<Row[]>`, `markSynced(ids: string[]): Promise<void>`.

- [ ] **Step 1: Write the failing tests:**
  - `api`: a reply that is HTML rejects with `bad_reply`; `{ok:false,error:"bad_passcode"}` rejects with `bad_passcode`; a `fetchFn` that throws rejects with `offline`; HTTP 500 rejects with `bad_reply`; the request is a POST with `Content-Type: text/plain` and the body carries the passcode.
  - `parseBootstrap`: the three price spellings; blank fall start; a Settings tab missing a key falls back to the seed value.
  - `sync`: 3 waiting, reply lists 2 written and 1 duplicate, all 3 marked, result `{sent: 3, waiting: 0, error: null}`; reply lists only 2 of 3 IDs, the third stays waiting; `bad_reply` marks nothing and returns `error: "bad_reply"`; `bad_passcode` marks nothing; 120 waiting rows go out as 50, 50, 20; a waiting row whose client is no longer in the client list is still sent unchanged.
- [ ] **Step 2: Run `npm run test:unit`.** Expected: FAIL.
- [ ] **Step 3: Implement both files.**
- [ ] **Step 4: Run `npm run test:unit`.** Expected: all pass.
- [ ] **Step 5: Commit**, message "Add script client and sync".

---

### Task 5: The Log screen

**Files:**
- Create: `app/index.html`, `app/styles.css`, `app/js/store.js`, `app/js/ui.js`, `app/js/main.js`, `tests/support/servers.js`
- Test: `tests/e2e/log.test.js`

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces:
  - `store.js`: `openStore(): Promise<Store>` with `addRows(rows)`, `listWaiting()`, `markSynced(ids)`, `listRecent(limit)`, `countWaiting()`, `saveCache(data)`, `loadCache()`, `getDevice()`, `setDevice({ url, passcode })`. One IndexedDB database `zavtek-joblog`, stores `rows` (key `id`, each record is a Row plus `synced: boolean`), `cache`, `device`.
  - `tests/support/servers.js`: `startApp(): Promise<{ url, close }>` serving `app/`; `startScript({ passcode, tabs }): Promise<{ url, sheet, close, setMode(m) }>` which runs the real `handle` from `Code.gs` against a fake sheet. `setMode("ok" | "html" | "down")` switches the reply to simulate a sign-in page or an outage.
- Stable test hooks (`data-testid`): `setup-url`, `setup-passcode`, `setup-save`, `today-stop`, `client-search`, `client-card`, `service-chip`, `with-dad`, `minutes`, `add-note`, `add-extra`, `add-materials`, `save`, `saved-banner`, `waiting-count`, `sync-now`, `recent-row`, `dad-work`, `error-banner`.

Behavior:
- First open with no saved script address shows a one-time setup form (address and passcode). After a successful `bootstrap` it never shows again.
- Log screen header shows today's date and the waiting count ("All synced" at zero).
- TODAY lists Active clients whose `usualDay` is today's weekday, each showing name, address and the visit price for today. Below it, a search box over all clients.
- Tapping a client opens the card: name, address, phone as a `tel:` link, a maps link, notes, then the form. The service defaults to "Weekly visit" when the client has a mow price, otherwise nothing is selected and Save is disabled until one is picked. `minutes` is prefilled from the client. `with-dad` remembers its last setting.
- Save writes the rows to the store, shows a banner for 2 seconds, returns to the Log screen, and starts a sync without waiting for it. The Save button is disabled from the first tap until the screen changes.
- Recent shows the last 20 rows, newest first, each marked "In workbook" or "Waiting".
- "Worked for dad today" opens a form with Mowing or Project, hours, note.
- Errors are shown in plain words: "Wrong passcode. Check it in Settings." and "Could not reach the workbook. Your entries are safe on this phone and will send later."
Field-use rules (added after reviewing the plan as the person using it between lawns):
- **Done stops are checked off.** A client logged today shows a gold check and moves to the bottom of TODAY, so the list reads as what is left.
- **Rain days.** Under TODAY, a "Still to do this week" list shows every Active client with a mow price and no visit row dated in the current Monday to Sunday week, whatever their usual day. Test hook `week-stop`.
- **Undo a mis-tap.** The saved banner carries an Undo button for 6 seconds (`undo`). Rows are stored at once with `held: true`; sync skips held rows; after 6 seconds, or on the next app open, held is cleared. Undo removes rows that are still held. Rows that have been sent are never removed. Store adds `releaseHeld(ids)`, `removeHeld(ids)`; `listWaiting` excludes held rows.
- **Logging late.** The date control is three buttons: Today, Yesterday, Pick a date (`date-today`, `date-yesterday`, `date-pick`). Future dates are refused.
- **Same thing twice.** Saving a visit for a client who already has a visit row on that date asks "Liz already has a visit on this date. Log another?" (`confirm-duplicate`).
- **Gloves and glare.** Body text at least 17 px, buttons at least 56 px high, navy on white or white on navy only, no grey-on-grey. Save is fixed to the bottom of the screen within thumb reach.
- **iPad.** At 768 px and wider the client card opens beside the list instead of replacing it.

Extra browser tests for these: logged stop shows the check and sorts last; a Tuesday client not yet visited appears under "Still to do this week" on Thursday and disappears once logged; Undo within 6 seconds leaves 0 rows on the phone and 0 in the sheet; no Undo means the row arrives after the hold; Yesterday writes yesterday's date; a second visit on the same date asks first; Save stays inside the viewport on a 390 x 664 screen with the form fully expanded.
- Layout targets a 390 px wide screen. Tap targets are at least 44 px high. No horizontal scrolling.

- [ ] **Step 1: Write `tests/support/servers.js`.**
- [ ] **Step 2: Write the failing browser tests** (launch `chromium` from `playwright` with the `devices["iPhone 14"]` profile, fixed clock on a Monday):
  - setup, then two taps log a mow: tap the first `today-stop`, tap `save`; the fake sheet's Log has 1 row with client "Liz", amount 60, dad_5050 30.
  - double tap on `save` produces 1 row in the sheet and 1 `recent-row`.
  - a "Projects only" client found through search: Save is disabled until a service is chosen.
  - extra hours plus materials produce 3 rows in the sheet with one shared `visit_id`.
  - worked for dad: 4 hours of mowing gives one `dad_work` row with `my_pay` 140.
  - script in `html` mode: after Save the row shows "Waiting", `waiting-count` shows 1, the sheet has 0 rows; switch to `ok`, tap `sync-now`, the sheet has 1 row and the count reads "All synced".
  - wrong passcode at setup shows the wrong-passcode message and stays on setup.
  - no visible text on any screen contains U+2014 or U+2013.
  - at 390 px width, `document.documentElement.scrollWidth` equals `clientWidth` on every screen.
- [ ] **Step 3: Run `npm run test:e2e`.** Expected: FAIL.
- [ ] **Step 4: Implement the store, UI and wiring.**
- [ ] **Step 5: Run `npm test`.** Expected: all pass.
- [ ] **Step 6: Take a screenshot of the Log screen and the client card** at `deviceScaleFactor: 2`, save to `docs/screens/`, and look at them for overlap or clipped text.
- [ ] **Step 7: Commit**, message "Add Log screen".

---

### Task 6: Opens and saves with no signal

**Files:**
- Create: `app/sw.js`, `app/manifest.webmanifest`, `app/icons/icon-180.png`, `app/icons/icon-512.png`, `netlify.toml`
- Modify: `app/index.html` (manifest link, Apple home-screen tags, service worker registration), `app/js/main.js` (sync when the app opens, on the `online` event, and on `visibilitychange` to visible)
- Test: `tests/e2e/offline.test.js`

**Interfaces:**
- Consumes: Task 5.
- Produces: a service worker that stores every file under `app/` at install under a cache named with `APP_VERSION`, serves them cache-first, removes older caches on activate, and never intercepts requests to other origins.

- [ ] **Step 1: Write the failing tests:**
  - load the app once online, set the browser context offline, reload: the Log screen appears with today's stops from the cached client list.
  - while offline, log two visits: `waiting-count` shows 2, the sheet has 0 rows.
  - close the page and open a new one in the same context, still offline: `waiting-count` still shows 2.
  - go back online and trigger the `online` event: within 5 seconds the sheet has 2 rows and the count reads "All synced".
  - every file in `app/` appears in the service worker's file list (test reads the folder and compares).
  - `manifest.webmanifest` has `display: "standalone"`, `name: "ZAVTEK Job Log"`, `short_name: "Job Log"`, `theme_color: "#0F1C2E"`.
- [ ] **Step 2: Run `npm run test:e2e`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Icons: navy square with a gold "Z", generated by a small script run once; commit the PNGs, not the generator's output folder. `netlify.toml`: `publish = "app"` and a header rule sending `Cache-Control: no-cache` for `sw.js`.
- [ ] **Step 4: Run `npm test`.** Expected: all pass.
- [ ] **Step 5: Commit**, message "Add offline support and home screen install".

---

### Task 7: The 2027 workbook and the setup guide

This task changes Jonathan's Google Drive. **Ask him before creating the file.**

**Files:**
- Create: `docs/setup-guide.md`
- Creates in Google Drive: a spreadsheet named `ZAVTEK 2027`

- [ ] **Step 1: With Jonathan's go-ahead, create `ZAVTEK 2027`** with tabs README, Clients, Services, Settings, Log and the exact headers from Task 3.
- [ ] **Step 2: Seed Clients** from the `Clients` tab of `ZAVTEK_v5-3` (ID `10h0HYeGKTAG_of-v399gKH1_jG_fL0wvs4c-c7gcYdc`). Skip Kevin Stein. Name on Documents is "Stefanie" for Stephanie, otherwise the client name. Statement codes: GR Greg, KA Kaley Schur, MS Merrie, JH Jeremy, ST Stephanie; two unique letters for the rest. Opening Balance: Liz 550, Kaley Schur 755, Greg 1005, Merrie 3520, Chad 440, others 0, each to be confirmed by Jonathan. Leave Usual Day and Minutes per Visit blank where unknown. Fall Start dates move to 2027. Kaley's city stays as in the workbook until Jonathan says which is right.
- [ ] **Step 3: Seed Services:** Weekly visit (client); Monthly bed weed control (flat, 80); Monthly bed maintenance (flat, 100); Weeding and general labor (hourly, 60); Cleanup and mulch labor (hourly, 65); Trimming and pruning (hourly, 70); Planting and sod labor (hourly, 75); Project / quote (quote). Category column marks the four hourly rates "estimate, edit me".
- [ ] **Step 4: Seed Settings** with the values in Global Constraints, using these labels: Dad project rate, Dad equipment fee, Dad mow rate, Dad equipment on my lawns, My rate on dad's mowing, My rate on dad's projects, Waste cost per yard, Mow split, Mow method, Signature.
- [ ] **Step 5: Write the README tab** in plain words: what each tab is, which cells Jonathan may edit, and that the Log tab is written by the app.
- [ ] **Step 6: Read every tab back** and compare to the seed values. Confirm no cell in the workbook contains U+2014 or U+2013.
- [ ] **Step 7: Write `docs/setup-guide.md`:** numbered steps with the exact menu names for opening Extensions, Apps Script; pasting `Code.gs`; running `setup` and `setPasscode`; Deploy, New deployment, Web app, Execute as Me, Access Anyone; copying the web app address; and what the Google permission warning means.
- [ ] **Step 8: Commit** `docs/setup-guide.md`, message "Add setup guide".

---

### Task 8: Publish and walk through it on the real iPhone

This task publishes a site and needs Jonathan present. **Ask before publishing.**

- [ ] **Step 1: With Jonathan's go-ahead, publish `app/` as a new Netlify site**, separate from the business website.
- [ ] **Step 2: Jonathan follows `docs/setup-guide.md`.** Add a client row named `TEST` to the Clients tab first.
- [ ] **Step 3: Walkthrough, each item confirmed by Jonathan looking at the workbook:**
  1. Add to Home Screen from Safari; the icon opens full screen.
  2. Enter the address and passcode; the client list appears.
  3. Log a visit for TEST; the row appears in the Log tab within a few seconds.
  4. Turn on Airplane Mode, close and reopen the app; it opens.
  5. Log two TEST visits in Airplane Mode; the count shows 2 waiting; the Log tab is unchanged.
  6. Turn Airplane Mode off and open the app; both rows arrive, once each.
  7. Time one usual-stop entry with a stopwatch; it is under 10 seconds.
- [ ] **Step 4: Remove the TEST rows and the TEST client** (Jonathan deletes them in the sheet).
- [ ] **Step 5: Record the walkthrough result** in `docs/setup-guide.md` under "Verified on", with the date and which items passed. Commit and push.

Anything that fails in Step 3 is fixed and retested before the app is described as working.
