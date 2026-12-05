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
  trip.stops.forEach((stop, i) => {
    const label = `Stop ${i + 1} (${stop.place.name})`;
    if (!Number.isInteger(stop.days) || stop.days < 1) {
      out.push(error("stop-days", `${label} needs at least 1 whole day.`));
    }
    for (const field of ["earliest", "latest"] as const) {
      const v = stop[field];
      if (v !== undefined && !isDate(v)) {
        out.push(error("stop-date", `${label} has a bad ${field} date.`));
      }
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
  if (!trip.arriveBy) return undefined;
  const daysLate = daysBetween(trip.arriveBy, plan.endDate);
  if (daysLate <= 0) return undefined;

  const fixes = [`remove ${plural(daysLate, "stop day")}`];
  const fittingMax = smallestFittingMax(trip, stops, table, trip.arriveBy);
  if (fittingMax !== undefined) fixes.push(`raise max driving to ${fittingMax} hours a day`);

  return error(
    "late",
    `You reach ${trip.end.name} on ${prettyDate(plan.endDate)}, ${plural(daysLate, "day")} late for ${prettyDate(trip.arriveBy)}. To fit, ${fixes.join(" or ")}.`,
    plan.endDate,
  );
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
