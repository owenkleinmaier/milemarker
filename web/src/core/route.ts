import { haversineMiles } from "./drive.ts";
import type { Day } from "./schedule.ts";
import type { Place } from "./types.ts";

export type LatLon = [number, number];
export type Focus = { kind: "leg" | "stop"; index: number };

const at = ([lat, lon]: LatLon): Place => ({ name: "", lat, lon, state: "" });

// cuts by each leg's share of the road distance, so loops and out-and-backs split correctly
export function splitRoute(line: LatLon[], legMiles: number[]): LatLon[][] {
  const first = line[0];
  if (!first || legMiles.length === 0) return [];
  const along = [0];
  for (let i = 1; i < line.length; i++) {
    along.push(
      (along[i - 1] ?? 0) + haversineMiles(at(line[i - 1] ?? first), at(line[i] ?? first)),
    );
  }
  const length = along.at(-1) ?? 0;
  const total = legMiles.reduce((sum, m) => sum + m, 0) || 1;

  const legs: LatLon[][] = [];
  let from = 0;
  let done = 0;
  legMiles.forEach((miles, k) => {
    done += miles;
    let to = line.length - 1;
    if (k < legMiles.length - 1) {
      const target = (done / total) * length;
      to = from;
      for (let j = from; j < line.length; j++) {
        if (Math.abs((along[j] ?? 0) - target) < Math.abs((along[to] ?? 0) - target)) to = j;
      }
    }
    legs.push(line.slice(from, to + 1));
    from = to;
  });
  return legs;
}

const same = (a: Place | undefined, b: Place) => a?.lat === b.lat && a?.lon === b.lon;

export function dayFocus(day: Day, places: Place[]): Focus | undefined {
  if (day.kind === "stop") return { kind: "stop", index: day.stopIndex ?? 0 };
  const drive = day.drives[0];
  if (!drive) return undefined;
  for (let i = 0; i < places.length - 1; i++) {
    if (same(places[i], drive.from) && same(places[i + 1], drive.to))
      return { kind: "leg", index: i };
  }
  return undefined;
}
