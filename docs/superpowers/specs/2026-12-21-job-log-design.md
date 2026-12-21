# ZAVTEK Job Log: design

Date: 2026-12-21. Status: Phase 1 (the log) approved by Jonathan on Dec 21. Later phases not yet approved.

## Why

ZAVTEK Landscape LLC does work that never gets billed, because jobs live in
Jonathan's head and in text threads until the end of the month. The fix is to
capture every piece of work in seconds, on the phone, at the property, and to
build billing and the settlement with his dad from that one record.

Jonathan is not a programmer. He runs the business from an iPhone and a Google
Sheets workbook.

## Goals

1. Log a visit or job in under 10 seconds on an iPhone, from the home screen.
2. Saving works with no signal. The entry is kept on the phone and sent later.
3. Every entry lands as a dated row in a Google Sheets workbook.
4. Client list, prices and rates come from the workbook. Nothing is typed twice.
5. Month end: one statement per client, built from the logged entries, as a PDF
   with a ready-to-send message.
6. Every entry records dad's share, so the settlement comes off the same data.
7. Mowing settlement is shown two ways: 50/50, and hourly.
8. Jonathan's own hours on dad's route are logged in the same app.
9. The app shows what is logged but not yet billed.

## Not in version 1

- Scheduling, route planning, reminders. (Version 1 only shows "today's usual
  stops" from a usual-day column.)
- Sending statements automatically. Jonathan sends each PDF himself by text or
  email, using the iPhone share button.
- Online payments, quotes and proposals, photos.
- A login for dad. One user, one passcode.
- Changing the 2026 workbook (ZAVTEK_v5-3). It stays frozen.
- The business website (the zavtek_pwa folder on Netlify). Untouched.

## What would make it a failure

- An entry is lost, or saved twice.
- A statement shows a wrong amount, or bills something already billed.
- Logging takes longer than writing a text message.
- Jonathan cannot tell whether an entry reached the workbook.
- An em dash or en dash appears in anything a client sees.

## Approaches considered

1. **Phone web app plus a small script inside the Google workbook. Chosen.**
   Free, data stays in Jonathan's Google account, few moving parts. Costs one
   ten-minute setup where he pastes the script and deploys it.
2. Phone web app plus a server function with a Google Cloud service key. More
   accounts and a secret key held outside Google. No gain for one user.
3. Google AppSheet. Monthly fee, cannot be built or tested from this
   environment, statements and the dad math fit it poorly.

The choice of how to build it was left to the builder by Jonathan. Option 1 is
the builder's call.

## Phases (changed Dec 21 at Jonathan's request: log first)

**Phase 1, the log. Approved.**

- The 2027 workbook with Clients, Services, Settings, Log and README tabs.
- The helper script: hand over Clients, Services and Settings; append entries
  to Log with duplicate protection.
- The Log screen: today's usual stops, client search, client card, entry form,
  "Worked for dad" entry.
- Offline saving, sync, and the waiting-to-sync count.
- A Recent list showing the last entries and whether each reached the
  workbook.
- Dad's share (50/50 and hourly) worked out and stored on every priced entry.
- Projects and anything with no standard price are saved without a price.
  Until Phase 2 they are priced by typing into the Log tab.
- Published and installed on the iPhone, with the guided walkthrough.

**Phase 2:** Unbilled screen, Needs pricing, editing and voiding entries.
**Phase 3:** Statements and PDF, Payments tab.
**Phase 4:** Dad screen, Settlement tab, Dad Payments tab.

Each later phase gets its own approval and its own plan. Phase 1 must not
block them: Log columns for statement number, void and dad amounts exist from
the start.

## The pieces

### 1. The 2027 workbook (new Google Sheet, "ZAVTEK 2027")

Plain tabs. The app only ever appends to Log and stamps two columns in it. It
never writes into a formula.

- **Clients**: name, name on documents (for example Stephanie is "Stefanie" on
  documents), address, city, phone, email, usual day, mow price, fall price,
  fall start date, standard minutes per visit, status (Active, Projects only,
  Inactive), notes. Seeded from the v5-3 Clients tab. Clients billed by the
  parents (Kevin Stein) are not seeded.
- **Services**: name, category, price type, standard price, hourly rate.
  Price type is one of: client price (mow and fall leaf visit, price comes from
  the client row), flat (for example monthly bed weed control), hourly, or
  quote (no standard price). Seeded from the service names used in 2026.
- **Settings**: dad project rate ($40), dad equipment fee (15%), dad mowing
  hourly rate ($35), dad equipment on my lawns (Yes in the seed), my rate on
  dad's mowing ($35), my rate on dad's projects ($40), waste cost per yard
  ($30), mow split (50%), signature line. All editable.
- **Log**: one row per entry. Written only by the app.
- **Payments**: typed by Jonathan in the sheet, as he does today. Date, client,
  amount, method, note.
- **Dad Payments**: typed in the sheet. Date, amount, direction, note.
- **Settlement**: formulas over Log, Payments and Dad Payments.
- **README**: plain-words instructions.

Starting client rates for extra hours are the builder's estimates, labeled as
such in the Services tab: weeding and general labor $60, cleanup and mulch $65,
trimming and pruning $70, planting and sod $75.

### 2. The helper script (lives inside the workbook)

Deliberately thin, because it cannot be tested from the build environment, only
in Jonathan's Google account. It does four things:

- Hand the app the Clients, Services and Settings tabs, plus Log and Payments
  rows for the current year.
- Append entries to Log. Each entry carries an ID made on the phone. An ID that
  is already in Log is skipped, so a retry can never create a duplicate.
- Update an existing Log row by ID (pricing an entry later, or voiding it).
- Stamp a statement number on a list of Log rows.

Every request must carry the passcode. The passcode is stored in the script's
private properties, not in a sheet cell.

### 3. The phone app

A web app installed to the iPhone home screen. Plain HTML, CSS and JavaScript
with no framework and no build step, so the published files are the files in
the repository. Hosted as its own Netlify site, separate from the website.

**Log screen (the one screen).** Opens on today's usual stops. All other
clients are one search away.

```
 ZAVTEK Job Log            2 waiting to sync
 Mon Apr 12
 ------------------------------------------
 TODAY
 [ Liz        666 Barberry Rd      Mow $60 ]
 [ Joey       249 Cedar Ave        Mow $60 ]
 [ Greg       1177 Hilary Ln       Mow $70 ]
 Search all clients...
 ------------------------------------------
 Worked for dad today
 ------------------------------------------
 Log | Unbilled 14 | Statements | Dad
```

Tapping a client opens their card: address, phone, notes, and the entry form
with their usual service already chosen.

```
 Liz   666 Barberry Rd   (773) ...   [call] [map]
 Service   [ Mow $60 ] [ Weeding ] [ Trim ] [ more ]
 With dad  [ yes ]      Minutes on lawn [ 35 ]
 + note    + extra hours    + materials
 [ SAVE ]
```

A usual stop is two taps: the client, then Save. Date is stamped
automatically and can be changed for work logged late.

**Entry types**

- **Visit at a client price** (mow, fall leaf visit). Price from the client
  row. Fall price applies from the client's fall start date, or Oct 1.
- **Flat or hourly service.** Price from Services, or hours times the rate.
- **Project or anything with no standard price.** Saved at once with no price.
  It goes to a "Needs pricing" list. Pricing it later asks for: price, dad
  hours, dad equipment yes or no, waste yards, my materials, dad's materials.
- **Worked for dad.** Mowing or project, hours, note. Paid at my rate from
  Settings. Never billed to a client.

**Unbilled screen.** Every entry with no statement number, grouped by client,
with a total, plus the Needs pricing list. This is the "nothing sits" view.

**Statements screen.** Pick a month. For each client with unbilled priced
entries in that month or earlier: a statement showing previous balance,
payments received, new charges by date, and total due. Output is a PDF made on
the phone, plus a short message to paste into a text or email. "Mark as sent"
stamps the statement number on those entries. Statement numbers follow the
2026 pattern: two client initials, then month and year, for example GR-0427.
Signed "Jonathan, ZAVTEK Landscape LLC". Colors and layout follow the sample
statement Jonathan will send. Until it arrives, a plain navy and gold layout.

**Dad screen.** Read from the same data:

- I owe dad for projects.
- I owe dad for mows, shown two ways side by side: 50/50, and hourly.
- Dad owes me for my hours on his route.
- Paid so far, each way.
- Held back: dad's share of what a client has been billed but has not paid.
- Due to dad today, under each of the two mowing methods.

### 4. Offline and sync

- The app's own files are stored on the phone, so it opens with no signal.
- Clients, services and settings are stored on the phone and refreshed whenever
  the app opens with signal.
- Save writes the entry to phone storage first, then tries to send. An entry is
  only marked synced when the script confirms the row was written.
- Unsent entries retry when the app opens, when signal returns, and when
  Jonathan taps Sync. The count of waiting entries is always visible.
- Limit to state plainly: an iPhone does not sync a home-screen app in the
  background. Entries send the next time the app is open with signal.

## Money rules

All amounts are worked out on the phone when the entry is saved or priced, and
written into the Log row as numbers, so the record does not change if a rate is
edited later.

**Mow or leaf visit, with dad**

- 50/50 share = visit price x mow split.
- Hourly share = minutes on lawn / 60 x dad mowing rate, plus 15% of the visit
  price when "dad equipment on my lawns" is Yes.
- Minutes on lawn means dad's own time on that lawn. Both numbers are stored on
  every visit. A Settings cell says which one is the agreed method; the other
  is shown for comparison.
- Without dad: both shares are zero.

**Project I sold, with dad**

- Base = price minus waste cost minus all materials.
- Equipment fee = 15% of base, only when dad's truck, trailer, ride-on mower or
  ladder was used.
- Dad share = dad hours x $40 + equipment fee + waste cost (he hauls it)
  + materials dad paid for.
- A flat amount agreed with dad can be typed instead and replaces the formula.

**Extra hours on a visit** are billed to the client at the service's hourly
rate. If dad worked them, his share is his hours x $40.

**My work for dad** = hours x my mowing rate or my project rate.

**Held back from dad**: for any client with an unpaid balance, dad's share of
the unpaid part is not due until the client pays (as with Merrie in 2026).

## Rules settled after review (builder's calls, modeled on the 2026 workbook)

1. **Balances.** Clients gets an "opening balance" column for money still owed
   from 2026, seeded from the v5-3 Balances tab and confirmed by Jonathan.
   Client balance = opening balance + all priced, non-void entries - all
   payments. On a statement: previous balance = opening balance + charges on
   earlier statements - payments to date. New charges = unbilled priced entries
   dated on or before the last day of the chosen month. The script hands over
   all Log and Payments rows, not only the current year.
2. **Held back from dad.** Proportional, as in 2026: dad's share of everything
   billed to that client x (client's unpaid balance / client's total billed).
   No matching of payments to single entries. Any amount still owed to or by
   dad from 2026 is one typed "opening balance with dad" cell in Settings.
3. **After a statement is marked sent, its entries are locked.** A correction
   is a new adjustment entry (plus or minus) that appears on the next
   statement, the way the $25 credit on GR-1126 was handled.
4. **Materials on a visit.** Jonathan types the amount charged to the client
   and who bought them (me or dad) with the cost. The app applies no markup of
   its own. It shows as its own line on the statement. If dad bought them, the
   cost is added to dad's share.
5. **Dad totals are netted.** Due to dad today = I owe dad - dad owes me
   - already paid - held back. Dad's share counts once an entry is priced.
6. **Statement numbers.** Clients gets a unique "statement code" column (GR,
   KA, MS, JH as used in 2026). Number = code, dash, month and two-digit year.
   A second statement for the same client and month adds -2.
7. **Extra hours.** My hours and dad's hours are entered separately. The 15%
   equipment fee applies to projects and to the hourly mowing comparison only,
   not to extra hours.

## Statement layout (from Jonathan's 2026 samples, received Dec 21)

The four sample invoices use four layouts and three numbering styles. The app
uses one: the layout of invoice ST-0826 (navy header band, gold rule, BILL TO
on the left, number, date, period and terms on the right, a table of
description, qty, rate and amount, total due, payment block, navy footer).

- Weekly visits are grouped into one line per price, for example "Weekly lawn
  mowing, weeks of May 4 through Jul 27", qty 13, rate $75.00. Other entries
  get one line each with the date in the description.
- Lines for previous balance and payments received sit above the total when
  they are not zero.
- Payment block and footer text come from Settings (Zelle name and number,
  check payee, optional cash discount and card fee lines).
- The samples contain em dashes, two cases of overlapping text, and one
  service period with the wrong year. The app's layout is tested against
  overlap, and dates come from the Log, so none of these can recur.
- Colors live in one place. Start with the samples' navy and gold.

## Wording rule

No em dash or en dash in statements, messages, PDF file names, or any text a
client can see. An automated test checks the statement and message output for
both characters.

## Privacy and safety

- The script's web address is reachable by anyone who has it, so the passcode
  is required on every request. Client addresses and phone numbers pass only
  between the phone and Jonathan's Google account.
- Entries are never deleted by the app. A wrong entry is marked void and stays
  visible in the sheet.

## How it gets tested

- Automated tests for every money rule, the fall price switch, statement
  totals, statement numbering, and the no-dash rule.
- Automated tests of the app in a phone-size browser against a stand-in for the
  script: save, save with no signal, reopen, sync, no duplicates.
- The script's logic is tested with a stand-in spreadsheet.
- Cannot be tested from the build environment: the real script inside Google,
  and a real iPhone. These are tested together with Jonathan in a guided
  walkthrough before anything is called working, using a test client row.

## Build order

1. Money rules and their tests.
2. The 2027 workbook, seeded from v5-3.
3. Helper script, and the guided setup.
4. Log screen with offline saving and sync.
5. Unbilled screen and Needs pricing.
6. Statements and PDF.
7. Dad screen.
8. Publish, install on the iPhone, walkthrough.

## Open items that do not block the build

- Dad has not confirmed $35 an hour for Jonathan's mowing help (2026 was $30).
  It is a Settings cell.
- Standard minutes per lawn for each mowing client. Needed for the hourly
  comparison. Jonathan to supply; blank means the hourly number shows as
  "needs minutes".
- Sample statement and final colors.
- Usual day for each mowing client.

## Left to the builder

File layout, storage method on the phone, PDF method, visual details, exact
column order in the workbook.
