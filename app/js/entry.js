// Turns a filled-in form into rows for the Log tab.
import { visitPrice, dadMowShares, dadHourlyShare, myPayFromDad, round2 } from "./money.js";

export const APP_VERSION = "1.0.0";

export const LOG_COLUMNS = [
  "id", "visit_id", "created_at", "date", "type", "client", "service", "qty", "rate", "amount",
  "with_dad", "minutes_on_lawn", "dad_hours", "dad_5050", "dad_hourly", "dad_amount",
  "materials_cost", "materials_paid_by", "my_pay", "needs_pricing", "note",
  "statement_no", "void", "app_version",
];

/** The phone's local calendar date as YYYY-MM-DD. Never uses UTC. */
export function localDateISO(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const blank = (v) => (v === null || v === undefined || (typeof v === "number" && Number.isNaN(v)) ? "" : v);
const num = (v) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

function emptyRow(shared, ctx) {
  const row = {};
  for (const c of LOG_COLUMNS) row[c] = "";
  return { ...row, ...shared, id: ctx.newId(), needs_pricing: false, app_version: APP_VERSION };
}

function serviceRow(serviceName, opts, shared, ctx) {
  const service = ctx.services.find((s) => s.name === serviceName);
  const client = ctx.clients.find((c) => c.name === shared.client);
  const s = ctx.settings;
  const row = emptyRow(shared, ctx);
  row.service = serviceName;
  const type = { client: "visit", hourly: "hourly", flat: "flat", quote: "project" }[service?.priceType] ?? "project";
  row.type = type;

  if (type === "visit") {
    row.with_dad = !!opts.withDad;
    row.minutes_on_lawn = blank(num(opts.minutes));
    row.qty = 1;
    const price = client ? visitPrice(client, shared.date) : null;
    if (price === null) { row.needs_pricing = true; return row; }
    const shares = dadMowShares({ price, withDad: !!opts.withDad, minutes: num(opts.minutes), settings: s });
    row.rate = price;
    row.amount = price;
    row.dad_5050 = shares.fifty;
    row.dad_hourly = blank(shares.hourly);
    row.dad_amount = s.mowMethod === "hourly" ? blank(shares.hourly) : shares.fifty;
    return row;
  }
  if (type === "hourly") {
    const hours = num(opts.hours);
    row.rate = blank(service.hourlyRate);
    row.dad_hours = blank(num(opts.dadHours));
    row.dad_amount = dadHourlyShare(num(opts.dadHours), s);
    if (hours === null || service.hourlyRate === null) { row.needs_pricing = true; row.qty = blank(hours); return row; }
    row.qty = hours;
    row.amount = round2(hours * service.hourlyRate);
    return row;
  }
  if (type === "flat") {
    row.qty = 1;
    row.dad_hours = blank(num(opts.dadHours));
    row.dad_amount = dadHourlyShare(num(opts.dadHours), s);
    if (service.price === null) { row.needs_pricing = true; return row; }
    row.rate = service.price;
    row.amount = service.price;
    return row;
  }
  row.needs_pricing = true; // project or unknown service: priced later
  return row;
}

/** Build every Log row produced by one tap of Save. */
export function buildEntries(form, ctx) {
  const shared = {
    visit_id: ctx.newId(),
    created_at: ctx.now.toISOString(),
    date: form.dateISO || localDateISO(ctx.now),
    client: form.kind === "dad_work" ? "" : form.clientName,
  };
  const rows = [];

  if (form.kind === "dad_work") {
    const row = emptyRow(shared, ctx);
    const hours = num(form.dadWork.hours) ?? 0;
    row.type = "dad_work";
    row.service = form.dadWork.kind;
    row.qty = hours;
    row.rate = form.dadWork.kind === "Project" ? ctx.settings.myRateDadProjects : ctx.settings.myRateDadMowing;
    row.my_pay = myPayFromDad(form.dadWork.kind, hours, ctx.settings);
    rows.push(row);
  } else {
    rows.push(serviceRow(form.serviceName, form, shared, ctx));
    if (form.extra) {
      rows.push(serviceRow(form.extra.serviceName, { hours: form.extra.hours, dadHours: form.extra.dadHours }, shared, ctx));
    }
    if (form.materials) {
      const row = emptyRow(shared, ctx);
      const cost = num(form.materials.cost) ?? 0;
      row.type = "materials";
      row.service = "Materials";
      row.qty = 1;
      row.amount = blank(num(form.materials.charge));
      row.rate = row.amount;
      row.materials_cost = cost;
      row.materials_paid_by = form.materials.paidBy;
      row.dad_amount = form.materials.paidBy === "dad" ? cost : 0;
      if (row.amount === "") row.needs_pricing = true;
      rows.push(row);
    }
  }
  rows[0].note = form.note || "";
  return rows;
}

/** A row as a list of cells in Log tab order. */
export function rowToArray(row) {
  return LOG_COLUMNS.map((c) => blank(row[c]));
}
