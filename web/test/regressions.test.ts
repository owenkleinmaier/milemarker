import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { FixedMatrixProvider, StraightLineProvider } from "../src/core/drive.ts";
import { importTrip } from "../src/core/io.ts";
import { bruteForceOrder, orderStops, routeHours } from "../src/core/order.ts";
import { planTrip } from "../src/core/plan.ts";
import { placeArb, stopArb } from "./arbitraries.ts";
import { place, workedTable, workedTrip } from "./fixtures.ts";

describe("review 1 regressions", () => {
  test("optimized is never worse than manual above 8 stops", () => {
    const table = new StraightLineProvider();
    fc.assert(
      fc.property(
        placeArb,
        placeArb,
        fc.uniqueArray(stopArb, { minLength: 9, maxLength: 9, selector: (s) => s.id }),
        (start, end, stops) => {
          const best = bruteForceOrder(start, stops, end, table);
          const trip = workedTrip({ start, end, stops: best, orderMode: "optimized" });
          const out = orderStops(trip, table);
          const cost = (s: typeof stops) => routeHours(start, s, end, table);
          expect(cost(out)).toBeLessThanOrEqual(cost(best) + 1e-9);
        },
      ),
      { numRuns: 15 },
    );
  });

  test("remove-stop-days fix is only offered when it actually fits", () => {
    // only 3 stop days can go without dropping a stop, and that still ends 06-10
    const late = planTrip(workedTrip({ arriveBy: "2027-06-08" }), workedTable).issues[0];
    expect(late?.code).toBe("late");
    expect(late?.message).not.toContain("remove");
    expect(late?.message).toContain("drop a stop or move your arrive-by date");
  });

  test("remove-stop-days fix accounts for hops that stop fitting on one day", () => {
    const trip = workedTrip({
      end: place("E"),
      stops: [{ id: "a", place: place("A"), days: 2 }],
      rules: { maxDriveHoursPerDay: 5, shortHopHours: 3 },
      arriveBy: "2027-06-01",
    });
    const table = new FixedMatrixProvider({ "Start>A": 3, "A>E": 3 });
    const late = planTrip(trip, table).issues[0];
    expect(late?.message).not.toContain("remove 1 stop day");
  });

  test("zero stops never suggests removing stop days", () => {
    const trip = workedTrip({ stops: [], arriveBy: "2027-06-01" });
    const late = planTrip(trip, new FixedMatrixProvider({ "Start>End": 22 })).issues[0];
    expect(late?.message).not.toContain("stop day");
  });

  test("infinite leg hours become a no-route error instead of hanging", () => {
    const table = { leg: () => ({ hours: Number.POSITIVE_INFINITY, miles: 0 }) };
    const plan = planTrip(workedTrip(), table);
    expect(plan.schedule).toBeNull();
    expect(plan.issues[0]?.code).toBe("no-route");
  });

  test("missing fixed-matrix pair becomes a no-route error", () => {
    const plan = planTrip(workedTrip(), new FixedMatrixProvider({ "Start>A": 1 }));
    expect(plan.issues[0]).toMatchObject({ level: "error", code: "no-route" });
  });

  test("duplicate stop ids are an input error", () => {
    const trip = workedTrip();
    const stops = trip.stops.map((s) => ({ ...s, id: "x" }));
    const plan = planTrip({ ...trip, stops }, workedTable);
    expect(plan.issues.map((i) => i.code)).toContain("duplicate-stop");
  });

  test("negative costs and reversed windows are input errors", () => {
    const trip = workedTrip({ budget: -1, costs: { ...workedTrip().costs, foodPerDay: -5 } });
    const stops = trip.stops.map((s, i) =>
      i === 0 ? { ...s, earliest: "2027-06-05", latest: "2027-06-01" } : s,
    );
    const codes = planTrip({ ...trip, stops }, workedTable).issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["negative-cost", "window"]));
  });

  test("import errors name the trip and a missing version", () => {
    const t = JSON.parse(JSON.stringify(workedTrip()));
    delete t.startDate;
    expect(() => importTrip(JSON.stringify(t))).toThrow("Trip is missing 'startDate'");
    delete t.version;
    expect(() => importTrip(JSON.stringify(t))).toThrow("File has no trip version");
  });
});
