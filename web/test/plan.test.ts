import { describe, expect, test } from "vitest";
import { planTrip } from "../src/core/plan.ts";
import { workedTable, workedTrip } from "./fixtures.ts";

describe("planTrip", () => {
  test("worked example: 13 days, no issues", () => {
    const plan = planTrip(workedTrip(), workedTable);
    expect(plan.schedule?.days).toHaveLength(13);
    expect(plan.budget?.total).toBeCloseTo(1100.4167, 3);
    expect(plan.issues).toEqual([]);
  });

  test("input errors stop planning", () => {
    const trip = workedTrip();
    const stops = trip.stops.map((s) => ({ ...s, days: 0 }));
    const plan = planTrip({ ...trip, stops }, workedTable);
    expect(plan.schedule).toBeNull();
    expect(plan.issues.every((i) => i.level === "error")).toBe(true);
    expect(plan.issues).toHaveLength(3);
  });

  test("errors come before warnings and notices", () => {
    const trip = workedTrip({
      arriveBy: "2027-06-12",
      costs: { ...workedTrip().costs, gasPrice: "live" },
    });
    const stops = trip.stops.map((s) => (s.id === "b" ? { ...s, earliest: "2027-06-05" } : s));
    const plan = planTrip({ ...trip, stops }, workedTable, {});
    expect(plan.issues.map((i) => i.level)).toEqual([
      "error",
      "warning",
      "notice",
      "notice",
      "notice",
      "notice",
    ]);
  });
});
