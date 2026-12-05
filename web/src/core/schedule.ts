import { addDays } from "./dates.ts";
import { type DriveTable, NoRouteError } from "./drive.ts";
import type { Place, Stop, Trip } from "./types.ts";

export type Drive = { from: Place; to: Place; hours: number; miles: number };

export type Day = {
  date: string;
  kind: "stop" | "drive";
  drives: Drive[];
  stopId?: string;
  stopIndex?: number;
  stopDay?: number;
};

export type LegPlan = Drive & { driveDays: number };

export type Schedule = { days: Day[]; legs: LegPlan[]; endDate: string };

const EPS = 1e-9;

export function schedule(trip: Trip, stops: Stop[], table: DriveTable): Schedule {
  const max = trip.rules.maxDriveHoursPerDay;
  const hopLimit = Math.min(trip.rules.shortHopHours, max);
  const days: Day[] = [];
  const legs: LegPlan[] = [];
  const nextDate = () => addDays(trip.startDate, days.length);
  const dayHours = (d: Day) => d.drives.reduce((sum, x) => sum + x.hours, 0);

  const addDriveDays = (drive: Drive): number => {
    const n = Math.max(1, Math.ceil(drive.hours / max - EPS));
    for (let i = 0; i < n; i++) {
      days.push({
        date: nextDate(),
        kind: "drive",
        drives: [{ ...drive, hours: drive.hours / n, miles: drive.miles / n }],
      });
    }
    return n;
  };

  const legBetween = (from: Place, to: Place): Drive => {
    const leg = table.leg(from, to);
    if (!Number.isFinite(leg.hours) || leg.hours < 0 || !Number.isFinite(leg.miles)) {
      throw new NoRouteError(from, to);
    }
    return { from, to, ...leg };
  };

  let here = trip.start;
  stops.forEach((stop, stopIndex) => {
    const drive = legBetween(here, stop.place);
    const isHop = drive.hours <= hopLimit + EPS;
    legs.push({ ...drive, driveDays: isHop ? 0 : addDriveDays(drive) });
    for (let d = 1; d <= stop.days; d++) {
      days.push({
        date: nextDate(),
        kind: "stop",
        drives: d === 1 && isHop ? [drive] : [],
        stopId: stop.id,
        stopIndex,
        stopDay: d,
      });
    }
    here = stop.place;
  });

  const final = legBetween(here, trip.end);
  const last = days.at(-1);
  const fitsOnLastDay =
    last !== undefined &&
    final.hours <= hopLimit + EPS &&
    dayHours(last) + final.hours <= max + EPS;
  if (fitsOnLastDay) {
    last.drives.push(final);
    legs.push({ ...final, driveDays: 0 });
  } else {
    legs.push({ ...final, driveDays: addDriveDays(final) });
  }

  return { days, legs, endDate: days.at(-1)?.date ?? trip.startDate };
}
