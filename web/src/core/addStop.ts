import { addDays } from "./dates.ts";
import type { DriveTable } from "./drive.ts";
import { routeHours } from "./order.ts";
import { type Plan, planTrip } from "./plan.ts";
import { baselineOf, type SuggestApiRequest, type SuggestedStop } from "./suggestLoop.ts";
import type { Stop, Trip } from "./types.ts";

export type Candidate = { stop: SuggestedStop; trip: Trip; plan: Plan };

const EXTRA_DAYS = 7;

export function addStopRequest(
  trip: Trip,
  plan: Plan | null,
  interests: string,
): SuggestApiRequest {
  const currentEnd = plan?.schedule?.endDate ?? trip.startDate;
  const req: SuggestApiRequest = {
    interests,
    start: trip.start,
    end: trip.end,
    startDate: trip.startDate,
    endDate: trip.arriveBy ?? addDays(currentEnd, EXTRA_DAYS),
    maxDriveHoursPerDay: trip.rules.maxDriveHoursPerDay,
    existing: trip.stops.map((s) => ({ name: s.place.name, place: s.place, days: s.days })),
    baseline: baselineOf(trip, plan),
  };
  if (trip.budget !== undefined) req.budget = trip.budget;
  return req;
}

// manual order: insert where it adds the least driving; optimized order is re-sorted by the planner
export function withStop(trip: Trip, suggested: SuggestedStop, table: DriveTable): Trip {
  const stop: Stop = {
    id: crypto.randomUUID(),
    place: suggested.place,
    days: suggested.days,
    note: suggested.reason,
    suggested: true,
  };
  const at = (i: number) => [...trip.stops.slice(0, i), stop, ...trip.stops.slice(i)];
  if (trip.orderMode === "optimized") return { ...trip, stops: at(trip.stops.length) };
  let best = 0;
  let bestHours = Number.POSITIVE_INFINITY;
  for (let i = 0; i <= trip.stops.length; i++) {
    const hours = routeHours(trip.start, at(i), trip.end, table);
    if (hours < bestHours) {
      best = i;
      bestHours = hours;
    }
  }
  return { ...trip, stops: at(best) };
}

export function candidatePlans(
  trip: Trip,
  accepted: SuggestedStop[],
  table: DriveTable,
): Candidate[] {
  return accepted.map((stop) => {
    const next = withStop(trip, stop, table);
    return { stop, trip: next, plan: planTrip(next, table) };
  });
}
