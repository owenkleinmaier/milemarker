import fc from "fast-check";
import type { Place, Stop, Trip } from "../src/core/types.ts";

export const dateArb = fc
  .date({ min: new Date("2026-01-01"), max: new Date("2030-12-31"), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));

export const placeArb: fc.Arbitrary<Place> = fc.record({
  name: fc.string({ minLength: 1, maxLength: 20 }),
  lat: fc.double({ min: 25, max: 49, noNaN: true }),
  lon: fc.double({ min: -124, max: -67, noNaN: true }),
  state: fc.constantFrom("TX", "CA", "WA", "OR", "NY"),
});

export const stopArb: fc.Arbitrary<Stop> = fc.record(
  {
    id: fc.uuid(),
    place: placeArb,
    days: fc.integer({ min: 1, max: 5 }),
    earliest: dateArb,
    latest: dateArb,
    lodgingPerNight: fc.integer({ min: 0, max: 300 }),
    note: fc.string(),
  },
  { requiredKeys: ["id", "place", "days"] },
);

export const tripArb: fc.Arbitrary<Trip> = fc.record(
  {
    version: fc.constant(1 as const),
    id: fc.uuid(),
    name: fc.string({ minLength: 1 }),
    startDate: dateArb,
    start: placeArb,
    end: placeArb,
    arriveBy: dateArb,
    budget: fc.integer({ min: 0, max: 20000 }),
    stops: fc.array(stopArb, { maxLength: 8 }),
    orderMode: fc.constantFrom("manual" as const, "optimized" as const),
    rules: fc.record({
      maxDriveHoursPerDay: fc.oneof(
        fc.integer({ min: 1, max: 12 }),
        fc.double({ min: 0.5, max: 12, noNaN: true }),
      ),
      shortHopHours: fc.oneof(
        fc.integer({ min: 0, max: 4 }),
        fc.double({ min: 0, max: 4, noNaN: true }),
      ),
    }),
    costs: fc.record({
      gasPrice: fc.oneof(fc.constant("live" as const), fc.double({ min: 1, max: 9, noNaN: true })),
      mpg: fc.integer({ min: 8, max: 60 }),
      lodgingPerNight: fc.integer({ min: 0, max: 300 }),
      foodPerDay: fc.integer({ min: 0, max: 150 }),
    }),
  },
  {
    requiredKeys: [
      "version",
      "id",
      "name",
      "startDate",
      "start",
      "end",
      "stops",
      "orderMode",
      "rules",
      "costs",
    ],
  },
);
