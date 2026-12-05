import { describe, expect, test } from "vitest";
import { ApiProvider } from "../src/api/apiProvider.ts";
import { StraightLineProvider } from "../src/core/drive.ts";
import { planTrip } from "../src/core/plan.ts";
import type { Place } from "../src/core/types.ts";
import { workedTrip } from "./fixtures.ts";

const a: Place = { name: "A", lat: 1, lon: 1, state: "TX" };
const b: Place = { name: "B", lat: 2, lon: 2, state: "TX" };
const c: Place = { name: "C", lat: 3, lon: 3, state: "TX" };

describe("ApiProvider", () => {
  test("builds a table from the server matrix, deduping places", async () => {
    const seen: Place[][] = [];
    const provider = new ApiProvider(async (places) => {
      seen.push(places);
      return {
        hours: [
          [0, 2, 5],
          [2.5, 0, 3],
          [5, 3, 0],
        ],
        miles: [
          [0, 100, 250],
          [120, 0, 150],
          [250, 150, 0],
        ],
      };
    });
    const table = await provider.table([a, b, c, a]);
    expect(seen[0]).toHaveLength(3);
    expect(table.leg(a, b)).toEqual({ hours: 2, miles: 100 });
    expect(table.leg(b, a)).toEqual({ hours: 2.5, miles: 120 });
    expect(table.notice).toBeUndefined();
  });

  test("an unroutable pair becomes a no-route error in the plan", async () => {
    const provider = new ApiProvider(async () => ({
      hours: [
        [0, null],
        [null, 0],
      ],
      miles: [
        [0, null],
        [null, 0],
      ],
    }));
    const start = { ...a, name: "Start" };
    const end = { ...b, name: "End" };
    const table = await provider.table([start, end]);
    const plan = planTrip(workedTrip({ start, end, stops: [] }), table);
    expect(plan.issues[0]?.code).toBe("no-route");
  });

  test("server failure falls back to straight-line times with a notice", async () => {
    const provider = new ApiProvider(async () => {
      throw new Error("Road routing is unavailable right now.");
    });
    const table = await provider.table([a, b]);
    expect(table.leg(a, b)).toEqual(new StraightLineProvider().leg(a, b));
    expect(table.notice).toContain("straight-line");
    expect(table.notice).toContain("Road routing is unavailable");
  });

  test("a single place needs no request", async () => {
    let calls = 0;
    const provider = new ApiProvider(async () => {
      calls++;
      return { hours: [], miles: [] };
    });
    await provider.table([a, a]);
    expect(calls).toBe(0);
  });
});

test("a stop added before the new matrix arrives gets a straight-line estimate, not a no-route error", async () => {
  const provider = new ApiProvider(async () => ({
    hours: [
      [0, 30],
      [30, 0],
    ],
    miles: [
      [0, 2000],
      [2000, 0],
    ],
  }));
  const start = { ...a, name: "Start" };
  const end = { ...b, name: "End" };
  const old = await provider.table([start, end]);
  expect(old.leg(start, c)).toEqual(new StraightLineProvider().leg(start, c));
  const plan = planTrip(workedTrip({ start, end, stops: [] }), old);
  expect(plan.issues.some((i) => i.code === "no-route")).toBe(false);
});
