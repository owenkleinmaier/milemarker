import { describe, expect, test } from "vitest";
import { FixedMatrixProvider, haversineMiles, StraightLineProvider } from "../src/core/drive.ts";
import type { Place } from "../src/core/types.ts";

const p = (name: string, lat = 0, lon = 0): Place => ({ name, lat, lon, state: "TX" });

describe("FixedMatrixProvider", () => {
  const fixed = new FixedMatrixProvider({ "Start>A": 2.5, "A>B": 5 });

  test("returns hours and miles at 50 mph", () => {
    expect(fixed.leg(p("Start"), p("A"))).toEqual({ hours: 2.5, miles: 125 });
  });
  test("looks up the reverse direction", () => {
    expect(fixed.leg(p("B"), p("A"))).toEqual({ hours: 5, miles: 250 });
  });
  test("same place is zero", () =>
    expect(fixed.leg(p("A"), p("A"))).toEqual({ hours: 0, miles: 0 }));
  test("missing leg throws", () => expect(() => fixed.leg(p("A"), p("Z"))).toThrow(/A.*Z/));
  test("table() resolves to a sync table", async () => {
    const table = await fixed.table([p("A"), p("B")]);
    expect(table.leg(p("A"), p("B")).hours).toBe(5);
  });
});

describe("StraightLineProvider", () => {
  const austin = { name: "Austin", lat: 30.2672, lon: -97.7431, state: "TX" };
  const dallas = { name: "Dallas", lat: 32.7767, lon: -96.797, state: "TX" };

  test("haversine Austin to Dallas is about 182 miles", () => {
    expect(haversineMiles(austin, dallas)).toBeGreaterThan(178);
    expect(haversineMiles(austin, dallas)).toBeLessThan(186);
  });
  test("road miles = haversine x 1.3, hours at 55 mph", () => {
    const leg = new StraightLineProvider().leg(austin, dallas);
    const miles = haversineMiles(austin, dallas) * 1.3;
    expect(leg.miles).toBeCloseTo(miles, 6);
    expect(leg.hours).toBeCloseTo(miles / 55, 6);
  });
});
