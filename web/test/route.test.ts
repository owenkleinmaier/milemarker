import { describe, expect, test } from "vitest";
import { dayFocus, splitRoute } from "../src/core/route.ts";
import type { Day } from "../src/core/schedule.ts";
import type { Place } from "../src/core/types.ts";

const line = (lons: number[]): [number, number][] => lons.map((lon) => [40, lon]);

describe("splitting the route into legs", () => {
  test("cuts the line where each leg's share of the distance ends", () => {
    const legs = splitRoute(line([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), [30, 70]);
    expect(legs).toHaveLength(2);
    expect(legs[0]?.at(0)).toEqual([40, 0]);
    expect(legs[0]?.at(-1)).toEqual([40, 3]);
    expect(legs[1]?.at(0)).toEqual([40, 3]);
    expect(legs[1]?.at(-1)).toEqual([40, 10]);
  });

  test("an out-and-back loop splits at the turnaround, not back at the start", () => {
    const legs = splitRoute(line([0, 1, 2, 3, 4, 5, 4, 3, 2, 1, 0]), [1, 1]);
    expect(legs[0]?.at(-1)).toEqual([40, 5]);
    expect(legs[1]?.at(-1)).toEqual([40, 0]);
  });

  test("no leg miles means one leg per straight segment is the caller's job; empty in, empty out", () => {
    expect(splitRoute([], [])).toEqual([]);
  });
});

const p = (name: string, lon: number): Place => ({ name, lat: 40, lon, state: "TX" });
const [start, a, b, end] = [p("Start", 0), p("A", 1), p("B", 2), p("End", 3)];
const places = [start, a, b, end] as Place[];
const drive = (from: Place, to: Place) => ({ from, to, hours: 3, miles: 150 });

describe("what a day focuses on the map", () => {
  test("a drive day focuses its leg", () => {
    const day: Day = { date: "2027-06-01", kind: "drive", drives: [drive(a, b)] };
    expect(dayFocus(day, places)).toEqual({ kind: "leg", index: 1 });
  });

  test("a stop day focuses the stop, even with a short hop in", () => {
    const day: Day = {
      date: "2027-06-02",
      kind: "stop",
      drives: [drive(start, a)],
      stopIndex: 0,
      stopDay: 1,
    };
    expect(dayFocus(day, places)).toEqual({ kind: "stop", index: 0 });
  });

  test("legs are matched by position, so a loop's last leg isn't mistaken for its first", () => {
    const loop = [start, a, { ...start }] as Place[];
    const day: Day = { date: "2027-06-03", kind: "drive", drives: [drive(a, loop[2] as Place)] };
    expect(dayFocus(day, loop)).toEqual({ kind: "leg", index: 1 });
  });
});
