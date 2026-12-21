/**
 * ZAVTEK Job Log helper. Lives inside the "ZAVTEK 2027" Google workbook.
 *
 * It does three things for the phone app:
 *   1. hands over the Clients, Services and Settings tabs,
 *   2. adds new rows to the Log tab,
 *   3. refuses to add the same entry twice.
 * It never edits or deletes an existing row.
 */

var LOG_COLUMNS = [
  "id", "visit_id", "created_at", "date", "type", "client", "service", "qty", "rate", "amount",
  "with_dad", "minutes_on_lawn", "dad_hours", "dad_5050", "dad_hourly", "dad_amount",
  "materials_cost", "materials_paid_by", "my_pay", "needs_pricing", "note",
  "statement_no", "void", "app_version"
];

var TAB_HEADERS = {
  Clients: ["Client", "Name on Documents", "Statement Code", "Address", "City", "Phone", "Email",
    "Usual Day", "Mow Price", "Fall Price", "Fall Start", "Minutes per Visit", "Status", "Opening Balance", "Notes"],
  Services: ["Service", "Category", "Price Type", "Standard Price", "Hourly Rate"],
  Settings: ["Setting", "Value"],
  Log: LOG_COLUMNS
};

/* ---------- Logic (no Google services here, so it can be tested) ---------- */

function isDate_(v) {
  return Object.prototype.toString.call(v) === "[object Date]";
}

function isBlankRow_(row) {
  for (var i = 0; i < row.length; i++) {
    if (row[i] !== "" && row[i] !== null && row[i] !== undefined) return false;
  }
  return true;
}

/**
 * Google Sheets treats text starting with = + - or @ as a formula.
 * A leading apostrophe makes Sheets keep it as the plain text that was typed.
 */
function plainText_(v) {
  return typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v;
}

/** Rows with a header row become a list of objects keyed by header text. */
function toObjects_(rows, io) {
  if (!rows || rows.length < 2) return [];
  var header = rows[0];
  var out = [];
  for (var r = 1; r < rows.length; r++) {
    if (isBlankRow_(rows[r])) continue;
    var obj = {};
    for (var c = 0; c < header.length; c++) {
      var key = String(header[c]);
      if (!key) continue;
      var v = rows[r][c];
      if (v === null || v === undefined) v = "";
      obj[key] = isDate_(v) ? io.formatDate(v) : v;
    }
    out.push(obj);
  }
  return out;
}

function bootstrap_(io) {
  var settings = {};
  var pairs = toObjects_(io.readTab("Settings"), io);
  for (var i = 0; i < pairs.length; i++) settings[String(pairs[i].Setting)] = pairs[i].Value;
  return {
    ok: true,
    clients: toObjects_(io.readTab("Clients"), io),
    services: toObjects_(io.readTab("Services"), io),
    settings: settings
  };
}

function append_(rows, io) {
  if (!rows || typeof rows.length !== "number") return { ok: false, error: "bad_request" };
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (!row || row.length !== LOG_COLUMNS.length || row[0] === "" || row[0] === null || row[0] === undefined) {
      return { ok: false, error: "bad_request" };
    }
  }
  return io.withLock(function () {
    var existing = io.readTab("Log");
    var seen = {};
    for (var r = 1; r < existing.length; r++) seen[String(existing[r][0])] = true;
    var written = [];
    var duplicates = [];
    var fresh = [];
    for (var j = 0; j < rows.length; j++) {
      var id = String(rows[j][0]);
      if (seen[id]) { duplicates.push(id); continue; }
      seen[id] = true;
      var clean = [];
      for (var k = 0; k < rows[j].length; k++) clean.push(plainText_(rows[j][k]));
      fresh.push(clean);
      written.push(id);
    }
    if (fresh.length) io.appendRows("Log", fresh);
    return { ok: true, written: written, duplicates: duplicates };
  });
}

/** Answer one request from the phone app. */
function handle(req, io) {
  if (!req || typeof req !== "object") return { ok: false, error: "bad_request" };
  var stored = io.getPasscode();
  if (!stored || req.passcode !== stored) return { ok: false, error: "bad_passcode" };
  if (req.action === "bootstrap") return bootstrap_(io);
  if (req.action === "append") return append_(req.rows, io);
  return { ok: false, error: "bad_request" };
}

/** Create any missing tab with its header row. Never touches a tab that exists. */
function setupWith(io) {
  var created = [];
  for (var name in TAB_HEADERS) {
    if (!io.hasTab(name)) { io.createTab(name, TAB_HEADERS[name]); created.push(name); }
  }
  return created;
}

/* ---------- Google side (runs only inside Google Sheets) ---------- */

function realIo_() {
  var book = SpreadsheetApp.getActive();
  return {
    getPasscode: function () {
      return PropertiesService.getScriptProperties().getProperty("PASSCODE") || "";
    },
    hasTab: function (name) { return book.getSheetByName(name) !== null; },
    createTab: function (name, header) {
      var sheet = book.insertSheet(name);
      sheet.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight("bold");
      sheet.setFrozenRows(1);
    },
    readTab: function (name) {
      var sheet = book.getSheetByName(name);
      return sheet ? sheet.getDataRange().getValues() : [];
    },
    appendRows: function (name, rows) {
      var sheet = book.getSheetByName(name);
      var first = sheet.getLastRow() + 1;
      var short = first + rows.length - 1 - sheet.getMaxRows();
      if (short > 0) sheet.insertRowsAfter(sheet.getMaxRows(), short); // grow the tab when it is full
      sheet.getRange(first, 1, rows.length, rows[0].length).setValues(rows);
      SpreadsheetApp.flush(); // make sure the rows are written before the lock is released
    },
    formatDate: function (d) {
      return Utilities.formatDate(d, book.getSpreadsheetTimeZone(), "yyyy-MM-dd");
    },
    withLock: function (fn) {
      var lock = LockService.getScriptLock();
      lock.waitLock(20000);
      try { return fn(); } finally { lock.releaseLock(); }
    }
  };
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** The phone app sends every request here. */
function doPost(e) {
  var req = null;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return reply_({ ok: false, error: "bad_request" }); }
  try { return reply_(handle(req, realIo_())); } catch (err) { return reply_({ ok: false, error: "server_error", detail: String(err) }); }
}

/** Opening the web address in a browser shows this, to confirm it is deployed. */
function doGet() {
  return ContentService.createTextOutput("ZAVTEK Job Log helper is running.");
}

/** Adds a ZAVTEK menu to the workbook. */
function onOpen() {
  SpreadsheetApp.getUi().createMenu("ZAVTEK")
    .addItem("Set up tabs", "setup")
    .addItem("Set passcode", "setPasscode")
    .addToUi();
}

/** Menu: create any missing tabs. Safe to run more than once. */
function setup() {
  var created = setupWith(realIo_());
  SpreadsheetApp.getUi().alert(created.length ? "Created: " + created.join(", ") : "All tabs are already here. Nothing changed.");
}

/** Menu: choose the passcode the phone app must send. */
function setPasscode() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.prompt("Passcode for the Job Log app", "Type a passcode of at least 8 characters.", ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK) return;
  var value = String(answer.getResponseText()).trim();
  if (value.length < 8) { ui.alert("Too short. Nothing was saved."); return; }
  PropertiesService.getScriptProperties().setProperty("PASSCODE", value);
  ui.alert("Passcode saved.");
}
