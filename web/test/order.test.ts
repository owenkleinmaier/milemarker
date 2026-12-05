import fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { DriveTable } from "../src/core/drive.ts";
import { StraightLineProvider } from "../src/core/drive.ts";
import { bruteForceOrder, heuristicOrder, orderStops, routeHours } from "../src/core/order.ts";
import type { Place, Stop } from "../src/core/types.ts";
import { placeArb, stopArb } from "./arbitraries.ts";
import { place, workedTrip } from "./fixtures.ts";

// places on a number line; drive hours = distance
const line: DriveTable = {
  leg: (a, b) => ({ hours: Math.abs(a.lat - b.lat), miles: Math.abs(a.lat - b.lat) * 50 }),
};
const at = (name: string, x: number): Place => ({ ...place(name), lat: x });
const stopAt = (name: string, x: number): Stop => ({ id: name, place: at(name, x), days: 1 });

const lineTrip = workedTrip({
  start: at("Start", 0),
  end: at("End", 4),
  stops: [stopAt("X", 3), stopAt("Y", 1), stopAt("Z", 2)],
});

describe("line example", () => {
  test("manual keeps X, Y, Z at 8 hours", () => {
    const stops = orderStops(lineTrip, line);
    expect(stops.map((s) => s.id)).toEqual(["X", "Y", "Z"]);
    expect(routeHours(lineTrip.start, stops, lineTrip.end, line)).toBe(8);
  });

  test("optimized is Y, Z, X at 4 hours", () => {
    const stops = orderStops({ ...lineTrip, orderMode: "optimized" }, line);
    expect(stops.map((s) => s.id)).toEqual(["Y", "Z", "X"]);
    expect(routeHours(lineTrip.start, stops, lineTrip.end, line)).toBe(4);
  });

  test("heuristic finds it too", () => {
    const stops = heuristicOrder(lineTrip.start, lineTrip.stops, lineTrip.end, line);
    expect(stops.map((s) => s.id)).toEqual(["Y", "Z", "X"]);
  });

  test("zero and one stop", () => {
    expect(bruteForceOrder(lineTrip.start, [], lineTrip.end, line)).toEqual([]);
    expect(heuristicOrder(lineTrip.start, [stopAt("X", 3)], lineTrip.end, line)).toHaveLength(1);
  });
});

describe("properties", () => {
  const table = new StraightLineProvider();
  const ids = (stops: Stop[]) => stops.map((s) => s.id).sort();
  const uniqueStops = (max: number) =>
    fc.uniqueArray(stopArb, { minLength: 0, maxLength: max, selector: (s) => s.id });
  const cost = (start: Place, stops: Stop[], end: Place) => routeHours(start, stops, end, table);

  test("output is a permutation and optimized <= manual", () => {
    fc.assert(
      fc.property(placeArb, placeArb, uniqueStops(10), (start, end, stops) => {
        const trip = workedTrip({ start, end, stops, orderMode: "optimized" });
        const out = orderStops(trip, table);
        expect(ids(out)).toEqual(ids(stops));
        expect(cost(start, out, end)).toBeLessThanOrEqual(cost(start, stops, end) + 1e-9);
      }),
      { numRuns: 60 },
    );
  });

  test("heuristic >= brute force", () => {
    fc.assert(
      fc.property(placeArb, placeArb, uniqueStops(7), (start, end, stops) => {
        const brute = cost(start, bruteForceOrder(start, stops, end, table), end);
        const heur = heuristicOrder(start, stops, end, table);
        expect(ids(heur)).toEqual(ids(stops));
        expect(cost(start, heur, end)).toBeGreaterThanOrEqual(brute - 1e-9);
      }),
      { numRuns: 60 },
    );
  });
});
