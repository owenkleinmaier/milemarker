import { type Budget, budget } from "./budget.ts";
import type { DriveTable } from "./drive.ts";
import { orderStops } from "./order.ts";
import { type Schedule, schedule } from "./schedule.ts";
import type { Issue, Stop, Trip } from "./types.ts";
import { inputIssues, planIssues } from "./validate.ts";

export type Plan = {
  stops: Stop[];
  schedule: Schedule | null;
  budget: Budget | null;
  issues: Issue[];
};

const LEVEL_RANK = { error: 0, warning: 1, notice: 2 } as const;

export function planTrip(trip: Trip, table: DriveTable, livePrices?: Record<string, number>): Plan {
  const bad = inputIssues(trip);
  if (bad.length > 0) return { stops: trip.stops, schedule: null, budget: null, issues: bad };

  const stops = orderStops(trip, table);
  const days = schedule(trip, stops, table);
  const cost = budget(trip, days, livePrices);
  const issues = [...planIssues(trip, stops, table, days, cost), ...cost.notices].sort(
    (a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level],
  );
  return { stops, schedule: days, budget: cost, issues };
}
