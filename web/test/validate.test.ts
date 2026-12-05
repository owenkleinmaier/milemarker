import { describe, expect, test } from "vitest";
import { budget } from "../src/core/budget.ts";
import { schedule } from "../src/core/schedule.ts";
import type { Trip } from "../src/core/types.ts";
import { inputIssues, planIssues } from "../src/core/validate.ts";
import { workedTable, workedTrip } from "./fixtures.ts";

const issues = (trip: Trip) => {
  const s = schedule(trip, trip.stops, workedTable);
  return planIssues(trip, trip.stops, workedTable, s, budget(trip, s));
};

describe("input", () => {
  test("clean trip has no input issues", () => expect(inputIssues(workedTrip())).toEqual([]));
  test("days < 1 is an error naming the stop", () => {
    const trip = workedTrip();
    const stops = trip.stops.map((s, i) => (i === 1 ? { ...s, days: 0 } : s));
    const out = inputIssues({ ...trip, stops });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ level: "error", code: "stop-days" });
    expect(out[0]?.message).toMatch(/B/);
  });
  test("max drive must be positive", () => {
    const out = inputIssues(workedTrip({ rules: { maxDriveHoursPerDay: 0, shortHopHours: 3 } }));
    expect(out[0]?.code).toBe("max-drive");
  });
});

describe("plan", () => {
  test("clean trip returns []", () => expect(issues(workedTrip())).toEqual([]));

  test("arrive-by one day short: late error with fixes", () => {
    const out = issues(workedTrip({ arriveBy: "2027-06-12" }));
    expect(out).toHaveLength(1);
    const late = out[0];
    expect(late).toMatchObject({ level: "error", code: "late", dayDate: "2027-06-13" });
    expect(late?.message).toContain("1 day late");
    expect(late?.message).toContain("remove 1 stop day");
    expect(late?.message).toContain("8 hours");
  });

  test("no max drive up to 10 fits: only the stop-day fix", () => {
    const out = issues(workedTrip({ arriveBy: "2027-06-08" }));
    expect(out[0]?.message).toContain("5 days late");
    expect(out[0]?.message).toContain("remove 5 stop days");
    expect(out[0]?.message).not.toContain("hours a day");
  });

  test("arriving on the date is fine", () =>
    expect(issues(workedTrip({ arriveBy: "2027-06-13" }))).toEqual([]));

  test("before earliest and after latest are warnings on their day", () => {
    const trip = workedTrip();
    const stops = trip.stops.map((s) =>
      s.id === "b"
        ? { ...s, earliest: "2027-06-05" }
        : s.id === "c"
          ? { ...s, latest: "2027-06-08" }
          : s,
    );
    const out = issues({ ...trip, stops });
    expect(out.map((i) => [i.level, i.code, i.dayDate])).toEqual([
      ["warning", "too-early", "2027-06-04"],
      ["warning", "too-late", "2027-06-09"],
    ]);
  });

  test("over budget is an error with the amount", () => {
    const out = issues(workedTrip({ budget: 1000 }));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ level: "error", code: "over-budget" });
    expect(out[0]?.message).toContain("$100.42");
  });
});
