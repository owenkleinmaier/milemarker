import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { exportFileName, exportTrip, importTrip } from "../src/core/io.ts";
import type { Trip } from "../src/core/types.ts";
import { tripArb } from "./arbitraries.ts";

const place = { name: "Austin", lat: 30.27, lon: -97.74, state: "TX" };
const trip: Trip = {
  version: 1,
  id: "t1",
  name: "Coast Run",
  startDate: "2027-06-01",
  start: place,
  end: place,
  stops: [{ id: "s1", place, days: 2 }],
  orderMode: "manual",
  rules: { maxDriveHoursPerDay: 6, shortHopHours: 3 },
  costs: { gasPrice: 3.5, mpg: 30, lodgingPerNight: 40, foodPerDay: 30 },
};

const withStops = (stops: unknown[]) => JSON.stringify({ ...trip, stops });

describe("import/export", () => {
  test("file name", () => expect(exportFileName(trip)).toBe("coast-run.milemarker.json"));
  test("round trip", () => expect(importTrip(exportTrip(trip))).toEqual(trip));
  test("bad JSON", () => expect(() => importTrip("{nope")).toThrow(/not valid JSON/));
  test("unknown version", () =>
    expect(() => importTrip(JSON.stringify({ ...trip, version: 2 }))).toThrow(
      "Unsupported trip version 2",
    ));
  test("stop missing days names the stop", () => {
    const stops = [1, 2, 3].map((i) => ({ id: `s${i}`, place, days: 1 }));
    delete (stops[2] as { days?: number }).days;
    expect(() => importTrip(withStops(stops))).toThrow("Stop 3 is missing 'days'");
  });
  test("bad date names the field", () =>
    expect(() => importTrip(JSON.stringify({ ...trip, startDate: "6/1/2027" }))).toThrow(
      "'startDate' must be a YYYY-MM-DD date",
    ));
  test("bad gas price", () =>
    expect(() =>
      importTrip(JSON.stringify({ ...trip, costs: { ...trip.costs, gasPrice: "cheap" } })),
    ).toThrow("'costs.gasPrice' must be a number or \"live\""));
  test("stop place missing state", () => {
    const stops = [{ id: "s1", place: { name: "X", lat: 1, lon: 1 }, days: 1 }];
    expect(() => importTrip(withStops(stops))).toThrow("Stop 1 is missing 'place.state'");
  });
  test("drops unknown fields", () => {
    const out = importTrip(JSON.stringify({ ...trip, extra: 1 }));
    expect(out).toEqual(trip);
  });

  test("round trip deep-equals for any trip", () => {
    fc.assert(
      fc.property(tripArb, (t) => {
        expect(importTrip(exportTrip(t))).toEqual(t);
      }),
    );
  });
});

test("a stop from a suggestion keeps its suggested mark through export and import", () => {
  const marked = {
    ...trip,
    stops: trip.stops.map((s, i) => (i === 0 ? { ...s, suggested: true } : s)),
  };
  expect(importTrip(exportTrip(marked)).stops[0]?.suggested).toBe(true);
  expect(() =>
    importTrip(exportTrip(marked).replace('"suggested": true', '"suggested": "yes"')),
  ).toThrow(/suggested/);
});
