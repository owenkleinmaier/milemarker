import type { DriveTable } from "./drive.ts";
import type { Place, Stop, Trip } from "./types.ts";

export const BRUTE_FORCE_LIMIT = 8;

export function routeHours(start: Place, stops: Stop[], end: Place, table: DriveTable): number {
  let total = 0;
  let here = start;
  for (const stop of stops) {
    total += table.leg(here, stop.place).hours;
    here = stop.place;
  }
  return total + table.leg(here, end).hours;
}

export function orderStops(trip: Trip, table: DriveTable): Stop[] {
  if (trip.orderMode === "manual") return trip.stops;
  const order = trip.stops.length <= BRUTE_FORCE_LIMIT ? bruteForceOrder : heuristicOrder;
  return order(trip.start, trip.stops, trip.end, table);
}

// depth-first over all orders, pruning any prefix already worse than the best full route
export function bruteForceOrder(
  start: Place,
  stops: Stop[],
  end: Place,
  table: DriveTable,
): Stop[] {
  let best = stops;
  let bestHours = routeHours(start, stops, end, table);
  const used = new Array<boolean>(stops.length).fill(false);
  const path: Stop[] = [];

  const visit = (here: Place, hours: number) => {
    if (hours >= bestHours) return;
    if (path.length === stops.length) {
      const total = hours + table.leg(here, end).hours;
      if (total < bestHours) {
        bestHours = total;
        best = [...path];
      }
      return;
    }
    stops.forEach((stop, i) => {
      if (used[i]) return;
      used[i] = true;
      path.push(stop);
      visit(stop.place, hours + table.leg(here, stop.place).hours);
      path.pop();
      used[i] = false;
    });
  };

  visit(start, 0);
  return best;
}

// 2-opt from nearest neighbour and from the given order, so optimized is never worse than manual
export function heuristicOrder(start: Place, stops: Stop[], end: Place, table: DriveTable): Stop[] {
  const fromNearest = twoOpt(start, nearestNeighbor(start, stops, table), end, table);
  const fromGiven = twoOpt(start, stops, end, table);
  const cost = (s: Stop[]) => routeHours(start, s, end, table);
  return cost(fromGiven) < cost(fromNearest) ? fromGiven : fromNearest;
}

function nearestNeighbor(start: Place, stops: Stop[], table: DriveTable): Stop[] {
  const left = [...stops];
  const out: Stop[] = [];
  let here = start;
  while (left.length > 0) {
    let bestIndex = 0;
    let bestHours = Number.POSITIVE_INFINITY;
    left.forEach((stop, i) => {
      const h = table.leg(here, stop.place).hours;
      if (h < bestHours) {
        bestHours = h;
        bestIndex = i;
      }
    });
    const [next] = left.splice(bestIndex, 1);
    if (!next) break;
    out.push(next);
    here = next.place;
  }
  return out;
}

// reverse segments while any reversal shortens the route; full re-cost so asymmetric tables work
function twoOpt(start: Place, stops: Stop[], end: Place, table: DriveTable): Stop[] {
  let route = stops;
  let hours = routeHours(start, route, end, table);
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 0; i < route.length - 1; i++) {
      for (let j = i + 1; j < route.length; j++) {
        const candidate = [
          ...route.slice(0, i),
          ...route.slice(i, j + 1).reverse(),
          ...route.slice(j + 1),
        ];
        const h = routeHours(start, candidate, end, table);
        if (h < hours - 1e-9) {
          route = candidate;
          hours = h;
          improved = true;
        }
      }
    }
  }
  return route;
}
