import { describe, expect, test } from "vitest";
import { budget, gasCost } from "../src/core/budget.ts";
import { schedule } from "../src/core/schedule.ts";
import { workedTable, workedTrip } from "./fixtures.ts";

const run = (trip = workedTrip(), prices?: Record<string, number>) =>
  budget(trip, schedule(trip, trip.stops, workedTable), prices);

describe("budget", () => {
  test("gas for one leg", () => expect(gasCost(300, 30, 3.5)).toBeCloseTo(35, 10));

  test("worked example totals, by hand", () => {
    // gas: (125+250+500+1100) mi / 30 mpg * 3.50 = 230.41666
    // lodging: 13 days -> 12 nights * 40 = 480; food: 13 * 30 = 390
    const b = run();
    expect(b.gas).toBeCloseTo((1975 / 30) * 3.5, 10);
    expect(b.lodging).toBe(480);
    expect(b.food).toBe(390);
    expect(b.total).toBeCloseTo(1100.4166667, 6);
    expect(b.notices).toEqual([]);
  });

  test("stop lodging override applies to nights spent there", () => {
    const trip = workedTrip();
    const [a, ...rest] = trip.stops;
    if (!a) throw new Error("fixture");
    const b = run({ ...trip, stops: [{ ...a, lodgingPerNight: 100 }, ...rest] });
    expect(b.lodging).toBe(480 + 2 * 60);
  });

  test("live gas uses the price for the leg's start state", () => {
    const trip = workedTrip({ costs: { ...workedTrip().costs, gasPrice: "live" } });
    const prices = { WA: 4.5, OR: 4, CA: 5, NV: 4.2 };
    const b = run(trip, prices);
    const expected = (125 * 4.5 + 250 * 4 + 500 * 5 + 1100 * 4.2) / 30;
    expect(b.gas).toBeCloseTo(expected, 10);
    expect(b.legs.map((l) => l.price)).toEqual([4.5, 4, 5, 4.2]);
  });

  test("live gas falls back to $3.50 with a notice", () => {
    const trip = workedTrip({ costs: { ...workedTrip().costs, gasPrice: "live" } });
    const b = run(trip, { WA: 4.5, OR: 4, CA: 5 });
    expect(b.legs.at(-1)?.price).toBe(3.5);
    expect(b.notices).toHaveLength(1);
    expect(b.notices[0]?.message).toMatch(/NV.*\$3\.50/);
  });
});
