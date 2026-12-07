import { describe, expect, test } from "vitest";
import { addStopRequest, candidatePlans, withStop } from "../src/core/addStop.ts";
import { addDays } from "../src/core/dates.ts";
import { StraightLineProvider } from "../src/core/drive.ts";
import { planTrip } from "../src/core/plan.ts";
import type { SuggestedStop } from "../src/core/suggestLoop.ts";
import type { Place, Trip } from "../src/core/types.ts";

const seattle: Place = { name: "Seattle", lat: 47.6, lon: -122.33, state: "WA" };
const austin: Place = { name: "Austin", lat: 30.27, lon: -97.74, state: "TX" };
const yosemite: Place = { name: "Yosemite", lat: 37.86, lon: -119.54, state: "CA" };
const crater: Place = { name: "Crater Lake", lat: 42.94, lon: -122.11, state: "OR" };
const bigBend: Place = { name: "Big Bend", lat: 29.25, lon: -103.25, state: "TX" };

const table = new StraightLineProvider();

const base = (overrides: Partial<Trip> = {}): Trip => ({
  version: 1,
  id: "t",
  name: "west",
  startDate: "2027-06-01",
  start: seattle,
  end: austin,
  stops: [{ id: "y", place: yosemite, days: 2 }],
  orderMode: "manual",
  rules: { maxDriveHoursPerDay: 8, shortHopHours: 3 },
  costs: { gasPrice: 3.5, mpg: 30, lodgingPerNight: 120, foodPerDay: 45 },
  ...overrides,
});

const suggested = (place: Place, days: number): SuggestedStop => ({
  name: place.name,
  state: place.state,
  days,
  reason: `see ${place.name}`,
  place,
});

describe("adding a suggested stop", () => {
  test("manual order puts the new stop where it adds the least driving", () => {
    const before = withStop(base(), suggested(crater, 1), table);
    expect(before.stops.map((s) => s.place.name)).toEqual(["Crater Lake", "Yosemite"]);
    const after = withStop(base(), suggested(bigBend, 1), table);
    expect(after.stops.map((s) => s.place.name)).toEqual(["Yosemite", "Big Bend"]);
  });

  test("the stop keeps its days and the reason becomes its note", () => {
    const stop = withStop(base(), suggested(crater, 2), table).stops[0];
    expect(stop).toMatchObject({ days: 2, note: "see Crater Lake", place: crater });
    expect(stop?.id).toBeTruthy();
  });

  test("optimized order just appends; the planner reorders", () => {
    const trip = withStop(base({ orderMode: "optimized" }), suggested(crater, 1), table);
    expect(trip.stops.map((s) => s.place.name)).toEqual(["Yosemite", "Crater Lake"]);
  });

  test("each candidate gets its own plan with the stop added", () => {
    const trip = base({ arriveBy: "2027-06-11" });
    const out = candidatePlans(trip, [suggested(crater, 1), suggested(bigBend, 4)], table);
    expect(out.map((c) => c.trip.stops.length)).toEqual([2, 2]);
    const errors = out.map((c) => c.plan.issues.filter((i) => i.level === "error").length);
    expect(errors[0]).toBe(0);
    expect(errors[1]).toBeGreaterThan(0);
  });

  test("the request sends the current stops and finishes by arrive-by", () => {
    const trip = base({ arriveBy: "2027-06-20", budget: 3000 });
    const plan = planTrip(trip, table);
    const req = addStopRequest(trip, plan, "hot springs");
    expect(req).toMatchObject({
      interests: "hot springs",
      start: seattle,
      end: austin,
      startDate: "2027-06-01",
      endDate: "2027-06-20",
      maxDriveHoursPerDay: 8,
      budget: 3000,
      existing: [{ name: "Yosemite", place: yosemite, days: 2 }],
      baseline: {
        days: plan.schedule?.days.length,
        cost: plan.budget?.total,
        dayCost: 165,
      },
    });
  });

  test("without arrive-by it allows a week past the current end", () => {
    const plan = planTrip(base(), table);
    const end = plan.schedule?.endDate ?? "";
    expect(addStopRequest(base(), plan, "x").endDate).toBe(addDays(end, 7));
  });
});

test("an added suggestion is marked as suggested", () => {
  const trip = withStop(base(), suggested(crater, 1), table);
  expect(trip.stops.find((s) => s.place === crater)?.suggested).toBe(true);
  expect(trip.stops.find((s) => s.place === yosemite)?.suggested).toBeUndefined();
});
