import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { addDays } from "../src/core/dates.ts";
import { FixedMatrixProvider, StraightLineProvider } from "../src/core/drive.ts";
import { schedule } from "../src/core/schedule.ts";
import { tripArb } from "./arbitraries.ts";
import { place, workedTable, workedTrip } from "./fixtures.ts";

const summarize = (trip = workedTrip()) =>
  schedule(trip, trip.stops, workedTable).days.map((d) => {
    const drive = d.drives.map((x) => `${x.from.name}>${x.to.name} ${x.hours}`).join(",");
    return `${d.date} ${d.kind}${d.stopDay ? ` ${d.stopId}${d.stopDay}` : ""}${drive ? ` [${drive}]` : ""}`;
  });

describe("worked example", () => {
  test("day by day", () => {
    expect(summarize()).toEqual([
      "2027-06-01 stop a1 [Start>A 2.5]",
      "2027-06-02 stop a2",
      "2027-06-03 drive [A>B 5]",
      "2027-06-04 stop b1",
      "2027-06-05 drive [B>C 5]",
      "2027-06-06 drive [B>C 5]",
      "2027-06-07 stop c1",
      "2027-06-08 stop c2",
      "2027-06-09 stop c3",
      "2027-06-10 drive [C>End 5.5]",
      "2027-06-11 drive [C>End 5.5]",
      "2027-06-12 drive [C>End 5.5]",
      "2027-06-13 drive [C>End 5.5]",
    ]);
  });

  test("ends 06-13 after 13 days", () => {
    const s = schedule(workedTrip(), workedTrip().stops, workedTable);
    expect(s.endDate).toBe("2027-06-13");
    expect(s.days).toHaveLength(13);
  });

  test("legs carry full hours and miles", () => {
    const s = schedule(workedTrip(), workedTrip().stops, workedTable);
    expect(s.legs.map((l) => [l.hours, l.miles, l.driveDays])).toEqual([
      [2.5, 125, 0],
      [5, 250, 1],
      [10, 500, 2],
      [22, 1100, 4],
    ]);
  });
});

describe("edge cases", () => {
  test("zero stops, long drive", () => {
    const trip = workedTrip({ stops: [], end: place("End") });
    const t = new FixedMatrixProvider({ "Start>End": 13 });
    const s = schedule(trip, [], t);
    expect(s.days.map((d) => d.drives[0]?.hours)).toEqual([13 / 3, 13 / 3, 13 / 3]);
  });

  test("zero stops, short hop is its own day", () => {
    const trip = workedTrip({ stops: [] });
    const s = schedule(trip, [], new FixedMatrixProvider({ "Start>End": 2 }));
    expect(s.days).toHaveLength(1);
    expect(s.days[0]?.kind).toBe("drive");
  });

  test("final short hop rides on the last stop day", () => {
    const trip = workedTrip({ stops: [{ id: "a", place: place("A"), days: 2 }] });
    const t = new FixedMatrixProvider({ "Start>A": 8, "A>End": 2 });
    const s = schedule(trip, trip.stops, t);
    expect(s.days.map((d) => d.kind)).toEqual(["drive", "drive", "stop", "stop"]);
    expect(s.days[3]?.drives.map((d) => d.to.name)).toEqual(["End"]);
  });

  test("hop in and hop out of a one-day stop that would exceed max gets its own day", () => {
    const trip = workedTrip({
      stops: [{ id: "a", place: place("A"), days: 1 }],
      rules: { maxDriveHoursPerDay: 4, shortHopHours: 3 },
    });
    const t = new FixedMatrixProvider({ "Start>A": 3, "A>End": 3 });
    const s = schedule(trip, trip.stops, t);
    expect(s.days.map((d) => d.kind)).toEqual(["stop", "drive"]);
  });

  test("loop trip", () => {
    const home = place("Home");
    const trip = workedTrip({
      start: home,
      end: home,
      stops: [{ id: "a", place: place("A"), days: 1 }],
    });
    const s = schedule(trip, trip.stops, new FixedMatrixProvider({ "Home>A": 7 }));
    expect(s.days.map((d) => d.kind)).toEqual(["drive", "drive", "stop", "drive", "drive"]);
    expect(s.endDate).toBe("2027-06-05");
  });

  test("short hop limit is capped by max drive", () => {
    const trip = workedTrip({ rules: { maxDriveHoursPerDay: 2, shortHopHours: 3 } });
    const s = schedule(trip, trip.stops, workedTable);
    expect(s.days[0]?.kind).toBe("drive");
  });
});

describe("properties", () => {
  const provider = new StraightLineProvider();
  const validTrip = tripArb.filter((t) => t.rules.maxDriveHoursPerDay > 0);

  test("dates contiguous, counts add up, no day over max, no hop over shortHop", () => {
    fc.assert(
      fc.property(validTrip, (trip) => {
        const s = schedule(trip, trip.stops, provider);
        const max = trip.rules.maxDriveHoursPerDay;
        const hop = Math.min(trip.rules.shortHopHours, max);
        s.days.forEach((d, i) => {
          expect(d.date).toBe(addDays(trip.startDate, i));
          const hours = d.drives.reduce((sum, x) => sum + x.hours, 0);
          expect(hours).toBeLessThanOrEqual(max + 1e-9);
          if (d.kind === "stop")
            for (const x of d.drives) expect(x.hours).toBeLessThanOrEqual(hop + 1e-9);
        });
        expect(new Set(s.days.map((d) => d.date)).size).toBe(s.days.length);
        const stopDays = trip.stops.reduce((sum, st) => sum + st.days, 0);
        const driveDays = s.days.filter((d) => d.kind === "drive").length;
        expect(s.days.length).toBe(stopDays + driveDays);
        expect(s.endDate).toBe(s.days.at(-1)?.date);

        // every leg is driven exactly once, split evenly over ceil(t / max) days unless it's a hop
        const driven = s.days.flatMap((d) => d.drives).reduce((sum, x) => sum + x.hours, 0);
        const legHours = s.legs.reduce((sum, l) => sum + l.hours, 0);
        expect(driven).toBeCloseTo(legHours, 6);
        for (const leg of s.legs) {
          if (leg.driveDays === 0) {
            expect(leg.hours).toBeLessThanOrEqual(hop + 1e-9);
            continue;
          }
          expect(leg.driveDays).toBe(Math.max(1, Math.ceil(leg.hours / max - 1e-9)));
          const parts = s.days.filter(
            (d) =>
              d.kind === "drive" && d.drives[0]?.to === leg.to && d.drives[0]?.from === leg.from,
          );
          expect(parts.length).toBeGreaterThanOrEqual(leg.driveDays);
          for (const p of parts)
            expect(p.drives[0]?.hours).toBeCloseTo(leg.hours / leg.driveDays, 9);
        }
      }),
    );
  });
});
