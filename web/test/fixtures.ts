import { FixedMatrixProvider } from "../src/core/drive.ts";
import type { Place, Trip } from "../src/core/types.ts";

export const place = (name: string, state = "TX", lat = 0, lon = 0): Place => ({
  name,
  lat,
  lon,
  state,
});

// worked example from the spec: miles = hours x 50
export const workedTable = new FixedMatrixProvider({
  "Start>A": 2.5,
  "A>B": 5,
  "B>C": 10,
  "C>End": 22,
});

export function workedTrip(overrides: Partial<Trip> = {}): Trip {
  return {
    version: 1,
    id: "worked",
    name: "Worked example",
    startDate: "2027-06-01",
    start: place("Start", "WA"),
    end: place("End", "TX"),
    stops: [
      { id: "a", place: place("A", "OR"), days: 2 },
      { id: "b", place: place("B", "CA"), days: 1 },
      { id: "c", place: place("C", "NV"), days: 3 },
    ],
    orderMode: "manual",
    rules: { maxDriveHoursPerDay: 6, shortHopHours: 3 },
    costs: { gasPrice: 3.5, mpg: 30, lodgingPerNight: 40, foodPerDay: 30 },
    ...overrides,
  };
}
