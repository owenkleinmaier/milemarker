import type { Budget } from "./budget.ts";
import { daysBetween, isDate } from "./dates.ts";
import type { DriveTable } from "./drive.ts";
import { money, plural, prettyDate } from "./format.ts";
import { type Schedule, schedule } from "./schedule.ts";
import type { Issue, Stop, Trip } from "./types.ts";

const MAX_SUGGESTED_DRIVE = 10;

const error = (code: string, message: string, dayDate?: string): Issue =>
  dayDate ? { level: "error", code, message, dayDate } : { level: "error", code, message };

export function inputIssues(trip: Trip): Issue[] {
  const out: Issue[] = [];
  const { rules, costs } = trip;
  if (!isDate(trip.startDate)) {
    out.push(error("start-date", "Start date must be a real YYYY-MM-DD date."));
  }
  if (trip.arriveBy !== undefined && !isDate(trip.arriveBy)) {
    out.push(error("arrive-by", "Arrive-by must be a real YYYY-MM-DD date."));
  }
  if (!(rules.maxDriveHoursPerDay > 0)) {
    out.push(error("max-drive", "Max driving per day must be more than 0 hours."));
  }
  if (!(rules.shortHopHours >= 0)) {
    out.push(error("short-hop", "Short hop hours can't be negative."));
  }
  if (!(costs.mpg > 0)) out.push(error("mpg", "MPG must be more than 0."));
  const amounts = [costs.lodgingPerNight, costs.foodPerDay, trip.budget ?? 0];
  if (costs.gasPrice !== "live") amounts.push(costs.gasPrice);
  if (amounts.some((n) => !(n >= 0))) {
    out.push(error("negative-cost", "Prices and budget can't be negative."));
  }
  const ids = new Set<string>();
  trip.stops.forEach((stop, i) => {
    const label = `Stop ${i + 1} (${stop.place.name})`;
    if (!Number.isInteger(stop.days) || stop.days < 1) {
      out.push(error("stop-days", `${label} needs at least 1 whole day.`));
    }
    if (ids.has(stop.id))
      out.push(error("duplicate-stop", `${label} has the same id as another stop.`));
    ids.add(stop.id);
    if (stop.lodgingPerNight !== undefined && !(stop.lodgingPerNight >= 0)) {
      out.push(error("negative-cost", `${label} has a negative lodging price.`));
    }
    for (const field of ["earliest", "latest"] as const) {
      const v = stop[field];
      if (v !== undefined && !isDate(v)) {
        out.push(error("stop-date", `${label} has a bad ${field} date.`));
      }
    }
    if (stop.earliest && stop.latest && stop.earliest > stop.latest) {
      out.push(error("window", `${label} has its earliest date after its latest date.`));
    }
  });
  return out;
}

export function planIssues(
  trip: Trip,
  stops: Stop[],
  table: DriveTable,
  plan: Schedule,
  cost: Budget,
): Issue[] {
  const out: Issue[] = [];
  const late = lateIssue(trip, stops, table, plan);
  if (late) out.push(late);

  for (const stop of stops) {
    const stopDays = plan.days.filter((d) => d.stopId === stop.id);
    const first = stopDays[0]?.date;
    const last = stopDays.at(-1)?.date;
    if (first && stop.earliest && first < stop.earliest) {
      out.push({
        level: "warning",
        code: "too-early",
        message: `You reach ${stop.place.name} on ${prettyDate(first)}, before its earliest date of ${prettyDate(stop.earliest)}.`,
        dayDate: first,
      });
    }
    if (last && stop.latest && last > stop.latest) {
      out.push({
        level: "warning",
        code: "too-late",
        message: `You're still at ${stop.place.name} on ${prettyDate(last)}, after its latest date of ${prettyDate(stop.latest)}.`,
        dayDate: last,
      });
    }
  }

  if (trip.budget !== undefined && cost.total > trip.budget + 0.005) {
    const over = money(cost.total - trip.budget);
    out.push(
      error(
        "over-budget",
        `The trip costs about ${money(cost.total)}, ${over} over your ${money(trip.budget)} budget.`,
      ),
    );
  }
  return out;
}

function lateIssue(
  trip: Trip,
  stops: Stop[],
  table: DriveTable,
  plan: Schedule,
): Issue | undefined {
  const arriveBy = trip.arriveBy;
  if (!arriveBy) return undefined;
  const daysLate = daysBetween(arriveBy, plan.endDate);
  if (daysLate <= 0) return undefined;

  const fixes: string[] = [];
  const trimmed = stopDaysToTrim(trip, stops, table, arriveBy);
  if (trimmed !== undefined) fixes.push(`remove ${plural(trimmed, "stop day")}`);
  const fittingMax = smallestFittingMax(trip, stops, table, arriveBy);
  if (fittingMax !== undefined) fixes.push(`raise max driving to ${fittingMax} hours a day`);
  const noFix = stops.length
    ? `Trimming stop days or driving up to ${MAX_SUGGESTED_DRIVE} hours a day won't fit it; drop a stop or move your arrive-by date.`
    : `Even ${MAX_SUGGESTED_DRIVE} hours of driving a day won't fit it; move your arrive-by date.`;
  const fix = fixes.length ? `To fit, ${fixes.join(" or ")}.` : noFix;

  return error(
    "late",
    `You reach ${trip.end.name} on ${prettyDate(plan.endDate)}, ${plural(daysLate, "day")} late for ${prettyDate(arriveBy)}. ${fix}`,
    plan.endDate,
  );
}

// take a day from the longest stay until the re-run schedule fits; every stop keeps at least 1 day
function stopDaysToTrim(
  trip: Trip,
  stops: Stop[],
  table: DriveTable,
  arriveBy: string,
): number | undefined {
  const trimmed = stops.map((s) => ({ ...s }));
  for (let removed = 1; ; removed++) {
    const longest = trimmed.reduce<Stop | undefined>(
      (a, s) => (s.days > (a?.days ?? 1) ? s : a),
      undefined,
    );
    if (!longest) return undefined;
    longest.days -= 1;
    if (schedule(trip, trimmed, table).endDate <= arriveBy) return removed;
  }
}

function smallestFittingMax(
  trip: Trip,
  stops: Stop[],
  table: DriveTable,
  arriveBy: string,
): number | undefined {
  const from = Math.floor(trip.rules.maxDriveHoursPerDay) + 1;
  for (let max = from; max <= MAX_SUGGESTED_DRIVE; max++) {
    const rules = { ...trip.rules, maxDriveHoursPerDay: max };
    if (schedule({ ...trip, rules }, stops, table).endDate <= arriveBy) return max;
  }
  return undefined;
}
