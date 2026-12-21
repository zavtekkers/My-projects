// Money rules for the ZAVTEK Job Log. Pure functions, no side effects.

/** Round to cents. */
export function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Price of a weekly visit on a given date.
 * The fall price applies from the month and day of the client's fall start,
 * or from October 1 when none is set, through the end of that year.
 * Returns null when the client has no price.
 */
export function visitPrice(client, dateISO) {
  const regular = client.mowPrice ?? null;
  const fall = client.fallPrice ?? null;
  if (fall !== null) {
    // Only the month and day of the fall start matter, so last year's date keeps working.
    const start = `${dateISO.slice(0, 4)}-${client.fallStart ? client.fallStart.slice(5) : "10-01"}`;
    if (dateISO >= start) return fall;
  }
  return regular;
}

/**
 * Dad's share of a weekly visit, worked out both ways.
 * hourly is null when the minutes on the lawn are not known.
 */
export function dadMowShares({ price, withDad, minutes, settings }) {
  if (!withDad) return { fifty: 0, hourly: 0 };
  const fifty = round2(price * settings.mowSplit);
  if (minutes === null || minutes === undefined || minutes === "") return { fifty, hourly: null };
  const equipment = settings.dadEquipmentOnMyLawns ? price * settings.dadEquipmentPct : 0;
  const hourly = round2((minutes / 60) * settings.dadMowRate + equipment);
  return { fifty, hourly };
}

/** Dad's pay for hours he worked on one of my jobs. */
export function dadHourlyShare(dadHours, settings) {
  if (!dadHours) return 0;
  return round2(dadHours * settings.dadProjectRate);
}

/** My pay for hours I worked on dad's route or dad's projects. */
export function myPayFromDad(kind, hours, settings) {
  const rate = kind === "Project" ? settings.myRateDadProjects : settings.myRateDadMowing;
  return round2(hours * rate);
}
