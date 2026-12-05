import fc from "fast-check";
import { afterEach, describe, expect, test } from "vitest";
import { addDays, daysBetween, parseDate } from "../src/core/dates.ts";

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

describe("addDays", () => {
  test("adds days within a month", () => expect(addDays("2027-06-01", 12)).toBe("2027-06-13"));
  test("rolls into the next month", () => expect(addDays("2027-06-30", 1)).toBe("2027-07-01"));
  test("handles leap day", () => expect(addDays("2028-02-28", 1)).toBe("2028-02-29"));

  for (const tz of ["America/Indianapolis", "UTC"]) {
    test(`no skipped or doubled days across DST in ${tz}`, () => {
      process.env.TZ = tz;
      expect(addDays("2027-03-13", 1)).toBe("2027-03-14");
      expect(addDays("2027-03-14", 1)).toBe("2027-03-15");
      expect(addDays("2027-03-13", 2)).toBe("2027-03-15");
      expect(daysBetween("2027-03-13", "2027-03-15")).toBe(2);
    });
  }
});

describe("daysBetween", () => {
  test("counts days", () => expect(daysBetween("2027-06-01", "2027-06-13")).toBe(12));
  test("is negative when reversed", () =>
    expect(daysBetween("2027-06-13", "2027-06-01")).toBe(-12));
});

describe("parseDate", () => {
  test("rejects month 13", () => expect(() => parseDate("2027-13-01")).toThrow());
  test("rejects US format", () => expect(() => parseDate("6/1/2027")).toThrow());
  test("rejects Feb 30", () => expect(() => addDays("2027-02-30", 1)).toThrow());
  test("rejects Feb 29 in a non-leap year", () => expect(() => parseDate("2027-02-29")).toThrow());
});

test("addDays and daysBetween agree", () => {
  fc.assert(
    fc.property(
      fc.date({ min: new Date("1990-01-01"), max: new Date("2090-01-01"), noInvalidDate: true }),
      fc.integer({ min: -5000, max: 5000 }),
      (d, n) => {
        const start = d.toISOString().slice(0, 10);
        expect(daysBetween(start, addDays(start, n))).toBe(n);
      },
    ),
  );
});
