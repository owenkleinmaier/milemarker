import { expect, test } from "vitest";
import { StraightLineProvider } from "../src/core/drive.ts";
import { planTrip } from "../src/core/plan.ts";
import { tripSummary } from "../src/core/summary.ts";
import type { Place, Trip } from "../src/core/types.ts";

const bloomington: Place = { name: "Bloomington", lat: 39.17, lon: -86.53, state: "IN" };
const indy: Place = { name: "Indianapolis", lat: 39.77, lon: -86.16, state: "IN" };

const trip = (overrides: Partial<Trip> = {}): Trip => ({
  version: 1,
  id: "t",
  name: "",
  startDate: "2027-06-01",
  start: bloomington,
  end: indy,
  stops: [],
  orderMode: "manual",
  rules: { maxDriveHoursPerDay: 8, shortHopHours: 3 },
  costs: { gasPrice: 3.5, mpg: 30, lodgingPerNight: 120, foodPerDay: 45 },
  ...overrides,
});

const summarize = (t: Trip) => tripSummary(t, planTrip(t, new StraightLineProvider()));

test("one day is singular and the facts read in plain words", () => {
  const s = summarize(trip());
  expect(s?.facts[0]).toBe("1 day");
  expect(s?.facts[1]).toBe("arrives Jun 1");
  expect(s?.facts[2]).toMatch(/^est\. \$\d+$/);
});

test("more days are plural", () => {
  const s = summarize(trip({ stops: [{ id: "a", place: indy, days: 2 }], end: bloomington }));
  expect(s?.facts[0]).toMatch(/^\d+ days$/);
});

test("no status when there is no budget or arrive-by date", () => {
  expect(summarize(trip())?.status).toBeUndefined();
});

test("says what it fits when a budget or arrive-by is set", () => {
  expect(summarize(trip({ budget: 5000 }))?.status).toEqual({
    text: "under budget",
    level: "good",
  });
  expect(summarize(trip({ budget: 5000, arriveBy: "2027-06-05" }))?.status).toEqual({
    text: "under budget · on time",
    level: "good",
  });
});

test("errors win over the fits status", () => {
  expect(summarize(trip({ budget: 1 }))?.status).toEqual({ text: "1 error", level: "error" });
});

test("broken date windows show as warnings", () => {
  const t = trip({
    end: bloomington,
    stops: [{ id: "a", place: indy, days: 3, latest: "2027-06-01" }],
  });
  expect(summarize(t)?.status).toEqual({ text: "1 warning", level: "warning" });
});

test("a trip that can't be scheduled has no summary", () => {
  expect(tripSummary(trip(), { stops: [], schedule: null, budget: null, issues: [] })).toBeNull();
});
