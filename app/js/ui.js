// Builds the screens. No storage or network here: it draws what it is given
// and reports taps back through the handlers object.
import { visitPrice } from "./money.js";

/** Tiny element builder. Text is always set as text, never as HTML. */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "tid") el.setAttribute("data-testid", v);
    else if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "disabled") el.disabled = true;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const usd = (n) => (n === "" || n === null || n === undefined ? "" : `$${Number.isInteger(n) ? n : Number(n).toFixed(2)}`);

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2027-06-07" becomes "Mon Jun 7". */
export function niceDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${DAY[new Date(y, m - 1, d).getDay()]} ${MONTH[m - 1]} ${d}`;
}

function priceLabel(client, dateISO) {
  const price = visitPrice(client, dateISO);
  if (price === null) return "Needs a price";
  return `${price !== client.mowPrice ? "Leaf visit" : "Mow"} ${usd(price)}`;
}

function replace(node, ...children) {
  node.replaceChildren(...children.flat().filter(Boolean));
}

/* ---------- Header and alerts ---------- */

export function renderHeader(node, s, on) {
  const waiting = s.waiting;
  replace(node,
    h("div", { class: "hdr-row" },
      h("div", {},
        h("div", { class: "brand" }, "ZAVTEK ", h("span", { class: "brand-sub" }, "Job Log")),
        h("div", { class: "hdr-date" }, s.today ? niceDate(s.today) : "")),
      s.view !== "setup" && s.view !== "loading" && h("div", { class: "hdr-actions" },
        h("button", { class: `sync ${waiting ? "sync-waiting" : ""}`, tid: "sync-now", type: "button", onclick: on.syncNow, "aria-label": "Send waiting entries now" },
          h("span", { tid: "waiting-count" }, waiting ? `${waiting} waiting` : "All synced"),
          s.syncing ? h("span", { class: "sync-note" }, "Sending...") : (waiting ? h("span", { class: "sync-note" }, s.offline ? "No signal" : "Tap to send") : null)),
        h("button", { class: "icon-btn", tid: "open-settings", type: "button", onclick: on.openSettings, "aria-label": "Settings" }, "Settings"))));
}

export function renderAlerts(node, s) {
  const message = s.saveProblem || s.error || s.dataProblem;
  replace(node, message && h("div", { class: "alert", tid: "error-banner", role: "alert" }, message));
}

/* ---------- Setup ---------- */

export function renderSetup(node, s, on) {
  const url = h("input", { id: "setup-url", tid: "setup-url", type: "url", inputmode: "url", autocomplete: "off", autocapitalize: "off", spellcheck: "false", value: s.device?.url || "", placeholder: "https://script.google.com/..." });
  const pass = h("input", { id: "setup-pass", tid: "setup-passcode", type: "password", autocomplete: "off", value: s.device?.passcode || "" });
  replace(node,
    h("form", { class: "stack setup", onsubmit: (e) => { e.preventDefault(); on.saveSetup(url.value, pass.value); } },
      h("h1", {}, s.device ? "Settings" : "Connect to your workbook"),
      h("p", { class: "muted" }, "You do this once. Both come from the setup guide."),
      h("label", { for: "setup-url" }, "Workbook web address"), url,
      h("label", { for: "setup-pass" }, "Passcode"), pass,
      h("button", { class: "btn btn-primary", tid: "setup-save", type: "submit", disabled: s.busy }, s.busy ? "Checking..." : "Connect"),
      s.device && h("button", { class: "btn", tid: "setup-cancel", type: "button", onclick: on.back }, "Cancel")));
}

/* ---------- Log screen ---------- */

function stopButton(client, s, tid, on, done) {
  return h("button", { class: `stop ${done ? "stop-done" : ""}`, tid, type: "button", "data-done": String(!!done), onclick: () => on.openClient(client.name) },
    h("span", { class: "stop-main" },
      h("span", { class: "stop-name" }, client.name),
      h("span", { class: "stop-addr" }, client.address || client.city || "")),
    h("span", { class: "stop-side" }, done ? h("span", { class: "check", "aria-label": "Logged today" }, "\u2713 Logged") : priceLabel(client, s.today)));
}

export function renderSearchResults(node, s, on) {
  const q = s.search.trim().toLowerCase();
  const hits = q ? s.data.clients.filter((c) => `${c.name} ${c.address} ${c.city}`.toLowerCase().includes(q)).slice(0, 12) : [];
  replace(node,
    hits.map((c) => h("button", { class: "stop", tid: "search-result", type: "button", onclick: () => on.openClient(c.name) },
      h("span", { class: "stop-main" }, h("span", { class: "stop-name" }, c.name), h("span", { class: "stop-addr" }, c.address || c.city || "")),
      h("span", { class: "stop-side" }, c.status === "Active" ? "" : c.status))),
    q && !hits.length ? h("p", { class: "muted" }, "No client matches. Add them in the workbook's Clients tab.") : null);
}

export function renderList(node, s, on) {
  if (!s.data) { replace(node, h("p", { class: "muted" }, "Loading...")); return; }
  const weekday = s.weekday;
  const active = s.data.clients.filter((c) => c.status === "Active");
  const loggedToday = new Set(s.rows.filter((r) => r.date === s.today && r.client).map((r) => r.client));
  const visitedThisWeek = new Set(s.rows.filter((r) => r.type === "visit" && r.date >= s.weekStart && r.date <= s.weekEnd).map((r) => r.client));

  const today = active.filter((c) => c.usualDay === weekday);
  const todaySorted = [...today.filter((c) => !loggedToday.has(c.name)), ...today.filter((c) => loggedToday.has(c.name))];
  const week = active.filter((c) => c.usualDay !== weekday && (c.mowPrice !== null || c.fallPrice !== null) && !visitedThisWeek.has(c.name));

  const results = h("div", { class: "stops", id: "search-results" });
  const search = h("input", { tid: "client-search", type: "search", value: s.search, placeholder: "Search all clients", "aria-label": "Search all clients", autocomplete: "off",
    oninput: (e) => { on.search(e.target.value); renderSearchResults(results, s, on); } });

  replace(node,
    h("h2", {}, "Today"),
    todaySorted.length
      ? h("div", { class: "stops" }, todaySorted.map((c) => stopButton(c, s, "today-stop", on, loggedToday.has(c.name))))
      : h("p", { class: "muted" }, "No usual stops today. Search below, or set a Usual Day in the workbook."),
    week.length ? [h("h2", {}, "Still to do this week"),
      h("div", { class: "stops" }, week.map((c) => stopButton(c, s, "week-stop", on, false)))] : null,
    h("h2", {}, "Any client"), search, results,
    h("button", { class: "btn btn-wide", tid: "dad-work", type: "button", onclick: on.openDadWork }, "Worked for dad today"),
    h("h2", {}, "Recent"),
    s.recent.length
      ? h("ul", { class: "recent" }, s.recent.map((r) => h("li", { tid: "recent-row", class: "recent-row" },
          h("span", { class: "recent-main" },
            h("span", { class: "recent-who" }, r.type === "dad_work" ? "Worked for dad" : r.client),
            h("span", { class: "recent-what" }, `${niceDate(r.date)}, ${r.service}${r.type === "dad_work" ? `, ${r.qty} h` : ""}`)),
          h("span", { class: "recent-side" },
            h("span", { class: "recent-amt" }, r.needs_pricing ? "Needs pricing" : usd(r.type === "dad_work" ? r.my_pay : r.amount)),
            h("span", { class: r.synced ? "tag tag-ok" : "tag tag-wait" }, r.synced ? "In workbook" : "Waiting")))))
      : h("p", { class: "muted" }, "Nothing logged on this device yet."));
  renderSearchResults(results, s, on);
}

/* ---------- Entry forms ---------- */

function toggle(label, pressed, tid, onclick) {
  return h("button", { class: `chip ${pressed ? "chip-on" : ""}`, tid, type: "button", "aria-pressed": String(!!pressed), onclick }, label);
}
function numberField(label, tid, value, oninput, { step = "0.25", suffix = "" } = {}) {
  const id = `f-${tid}`;
  return h("div", { class: "field" }, h("label", { for: id }, label),
    h("div", { class: "field-row" },
      h("input", { id, tid, type: "number", inputmode: "decimal", min: "0", step, value: value ?? "", oninput: (e) => oninput(e.target.value) }),
      suffix && h("span", { class: "suffix" }, suffix)));
}
function dateButtons(f, s, on) {
  return h("div", { class: "field" }, h("span", { class: "label" }, "Date"),
    h("div", { class: "chips" },
      toggle("Today", f.dateISO === s.today, "date-today", () => on.setDate(s.today, { choice: "today" })),
      toggle("Yesterday", f.dateISO === s.yesterday, "date-yesterday", () => on.setDate(s.yesterday, { choice: "yesterday" })),
      h("input", { tid: "date-pick", type: "date", max: s.today, value: f.dateISO, "aria-label": "Pick a date", onchange: (e) => on.setDate(e.target.value, { quiet: true }), oninput: (e) => on.setDate(e.target.value, { quiet: true }) })),
    h("p", { class: "warn", tid: "date-warning", hidden: !(f.dateISO > s.today) }, "That date has not happened yet."));
}
function saveBar(s, on, label) {
  return h("div", { class: "savebar" },
    h("button", { class: "btn btn-primary btn-save", tid: "save", type: "button", disabled: !s.canSave || s.saving, onclick: on.save }, label));
}

export function renderCard(node, s, on) {
  if (s.view === "dadwork") return renderDadWork(node, s, on);
  if (s.view !== "card" || !s.form) { replace(node, h("p", { class: "muted pick-hint" }, "Pick a client to log a visit.")); return; }
  const f = s.form;
  const c = s.client;
  const service = s.data.services.find((x) => x.name === f.serviceName);
  const hourlyServices = s.data.services.filter((x) => x.priceType === "hourly");
  const where = [c?.address, c?.city].filter(Boolean).join(", ");

  replace(node, h("div", { class: "stack", tid: "client-card" },
    h("button", { class: "back", tid: "back", type: "button", onclick: on.back }, "\u2039 Back"),
    h("div", { class: "client-head" },
      h("h1", {}, f.clientName),
      where && h("a", { class: "link", href: `https://maps.apple.com/?q=${encodeURIComponent(where)}`, target: "_blank", rel: "noopener" }, where),
      c?.phone && h("a", { class: "link", href: `tel:${c.phone.replace(/[^\d+]/g, "")}` }, `Call ${c.phone}`),
      c?.notes && h("p", { class: "notes" }, c.notes)),

    h("div", { class: "field" }, h("span", { class: "label" }, "Service"),
      h("div", { class: "chips" }, s.data.services.map((sv) => toggle(
        sv.priceType === "client" && c ? `${sv.name}: ${priceLabel(c, f.dateISO <= s.today ? f.dateISO : s.today)}` :
          sv.priceType === "flat" && sv.price !== null ? `${sv.name} ${usd(sv.price)}` :
            sv.priceType === "hourly" && sv.hourlyRate !== null ? `${sv.name} ${usd(sv.hourlyRate)}/h` : sv.name,
        sv.name === f.serviceName, "service-chip", () => on.setService(sv.name))))),

    dateButtons(f, s, on),

    service && service.priceType !== "quote" && h("div", { class: "field" }, h("span", { class: "label" }, "Dad"),
      h("div", { class: "chips" }, toggle(f.withDad ? "With dad: yes" : "With dad: no", f.withDad, "with-dad", on.toggleDad))),
    service?.priceType === "client" && f.withDad && numberField("Dad's minutes on this lawn", "minutes", f.minutes, (v) => on.setField("minutes", v), { step: "1", suffix: "min" }),
    service?.priceType === "hourly" && numberField("Hours to bill", "hours", f.hours, (v) => on.setField("hours", v), { suffix: "h" }),
    (service?.priceType === "hourly" || service?.priceType === "flat") && f.withDad && numberField("Dad's hours", "dad-hours", f.dadHours, (v) => on.setField("dadHours", v), { suffix: "h" }),
    service?.priceType === "quote" && h("p", { class: "muted" }, "Saved without a price. You price it later."),

    h("div", { class: "chips" },
      toggle(f.noteOpen ? "Note" : "+ Note", f.noteOpen, "add-note", () => on.toggleSection("noteOpen")),
      service?.priceType !== "quote" && toggle(f.extraOpen ? "Extra hours" : "+ Extra hours", f.extraOpen, "add-extra", () => on.toggleSection("extraOpen")),
      toggle(f.matOpen ? "Materials" : "+ Materials", f.matOpen, "add-materials", () => on.toggleSection("matOpen"))),

    f.noteOpen && h("div", { class: "field" }, h("label", { for: "f-note" }, "Note"),
      h("textarea", { id: "f-note", tid: "note", rows: "2", oninput: (e) => on.setField("note", e.target.value) }, f.note)),

    f.extraOpen && service?.priceType !== "quote" && h("fieldset", { class: "box" }, h("legend", {}, "Extra hours, billed to the client"),
      hourlyServices.length
        ? [h("div", { class: "chips" }, hourlyServices.map((sv) => toggle(`${sv.name} ${usd(sv.hourlyRate)}/h`, sv.name === f.extra.serviceName, "extra-service", () => on.setExtra("serviceName", sv.name, true)))),
          numberField("Hours", "extra-hours", f.extra.hours, (v) => on.setExtra("hours", v), { suffix: "h" }),
          f.withDad && numberField("Dad's hours of those", "extra-dad-hours", f.extra.dadHours, (v) => on.setExtra("dadHours", v), { suffix: "h" })]
        : h("p", { class: "muted" }, "Add an hourly service in the workbook's Services tab first.")),

    f.matOpen && h("fieldset", { class: "box" }, h("legend", {}, "Materials"),
      numberField("Charge to the client", "mat-charge", f.materials.charge, (v) => on.setMaterials("charge", v), { step: "0.01", suffix: "$" }),
      numberField("What they cost", "mat-cost", f.materials.cost, (v) => on.setMaterials("cost", v), { step: "0.01", suffix: "$" }),
      h("div", { class: "chips" },
        toggle("I bought them", f.materials.paidBy === "me", "mat-paid-me", () => on.setMaterials("paidBy", "me", true)),
        toggle("Dad bought them", f.materials.paidBy === "dad", "mat-paid-dad", () => on.setMaterials("paidBy", "dad", true)))),

    saveBar(s, on, s.saving ? "Saving..." : "Save")));
}

function renderDadWork(node, s, on) {
  const f = s.form;
  replace(node, h("div", { class: "stack", tid: "dad-card" },
    h("button", { class: "back", tid: "back", type: "button", onclick: on.back }, "\u2039 Back"),
    h("h1", {}, "Worked for dad"),
    h("div", { class: "field" }, h("span", { class: "label" }, "What kind of work"),
      h("div", { class: "chips" },
        toggle(`His mowing ${usd(s.data.settings.myRateDadMowing)}/h`, f.dadWork.kind === "Mowing", "dad-kind-mowing", () => on.setDadWork("kind", "Mowing", true)),
        toggle(`His projects ${usd(s.data.settings.myRateDadProjects)}/h`, f.dadWork.kind === "Project", "dad-kind-project", () => on.setDadWork("kind", "Project", true)))),
    numberField("My hours", "dad-hours-worked", f.dadWork.hours, (v) => on.setDadWork("hours", v), { suffix: "h" }),
    dateButtons(f, s, on),
    h("div", { class: "field" }, h("label", { for: "f-note" }, "Note (which lawns or job)"),
      h("textarea", { id: "f-note", tid: "note", rows: "2", oninput: (e) => on.setField("note", e.target.value) }, f.note)),
    saveBar(s, on, s.saving ? "Saving..." : "Save")));
}

/* ---------- Toast and dialog ---------- */

export function renderToast(node, s, on) {
  replace(node, s.banner && h("div", { class: "toast", tid: "saved-banner" },
    h("span", {}, s.banner.text),
    h("button", { class: "toast-btn", tid: "undo", type: "button", onclick: on.undo }, "Undo")));
}

export function renderDialog(node, s, on) {
  replace(node, s.dup && h("div", { class: "overlay" },
    h("div", { class: "dialog", tid: "duplicate-dialog", role: "alertdialog", "aria-modal": "true" },
      h("p", {}, `${s.form.clientName} already has a visit on this date. Log another?`),
      h("button", { class: "btn btn-primary", tid: "confirm-duplicate", type: "button", onclick: on.confirmDuplicate }, "Yes, log another"),
      h("button", { class: "btn", tid: "cancel-duplicate", type: "button", onclick: on.cancelDuplicate }, "No, go back"))));
}
