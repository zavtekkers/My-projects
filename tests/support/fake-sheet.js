// An in-memory stand-in for the Google workbook, and a loader for script/Code.gs.
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const CODE = fileURLToPath(new URL("../../script/Code.gs", import.meta.url));

/** Load script/Code.gs the way Google would: as plain script, no modules. */
export function loadScript() {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(CODE, "utf8"), context, { filename: "Code.gs" });
  return context;
}

/** tabs: { TabName: rows[][] } including the header row. */
export function makeFakeSheet(tabs = {}, passcode = "garden42") {
  const sheet = {
    tabs: structuredClone(tabs),
    passcode,
    locks: 0,
    getPasscode: () => sheet.passcode,
    hasTab: (name) => name in sheet.tabs,
    createTab: (name, header) => { sheet.tabs[name] = [header.slice()]; },
    readTab: (name) => (sheet.tabs[name] || []).map((r) => r.slice()),
    appendRows: (name, rows) => { for (const r of rows) sheet.tabs[name].push(r.slice()); },
    formatDate: (d) => d.toISOString().slice(0, 10),
    withLock: (fn) => { sheet.locks++; return fn(); },
  };
  return sheet;
}

export function seededTabs(script) {
  const H = script.TAB_HEADERS;
  return {
    Clients: [Array.from(H.Clients),
      ["Liz", "Liz", "LZ", "666 Barberry Rd", "Highland Park IL", "(773) 818-0405", "", "Mon", 60, 100, "2027-11-01", 35, "Active", 550, "Fall leaf rate $100 from Nov 1."],
      ["Greg", "Greg", "GR", "1177 Hilary Ln", "Highland Park IL", "", "", "Tue", 70, 105, "", "", "Active", 1005, "Signed agreement."],
      ["", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
      ["Joey", "Joey", "JO", "249 Cedar Ave", "Highland Park IL", "", "", "Mon", "$60.00", "$100.00", "", 40, "Active", 0, ""],
      ["Brooks", "Brooks", "BR", "1232 Lincoln S", "Highland Park IL", "", "", "", "", "", "", "", "Projects only", 0, ""],
      ["Ashish", "Ashish", "AS", "395 Blue Ash Dr", "Buffalo Grove IL", "", "", "Mon", 60, "", "", "", "Inactive", 0, ""]],
    Services: [Array.from(H.Services),
      ["Weekly visit", "Mowing", "client", "", ""],
      ["Monthly bed weed control", "Beds", "flat", 80, ""],
      ["Weeding and general labor", "Labor (estimate, edit me)", "hourly", "", 60],
      ["Project / quote", "Project", "quote", "", ""]],
    Settings: [Array.from(H.Settings),
      ["Dad project rate", 40], ["Dad equipment fee", 0.15], ["Dad mow rate", 35], ["Dad equipment on my lawns", "Yes"],
      ["My rate on dad's mowing", 35], ["My rate on dad's projects", 40], ["Waste cost per yard", 30],
      ["Mow split", 0.5], ["Mow method", "5050"], ["Signature", "Jonathan, ZAVTEK Landscape LLC"]],
    Log: [Array.from(H.Log)],
  };
}
