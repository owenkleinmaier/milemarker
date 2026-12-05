import { money } from "./format.ts";
import type { Schedule } from "./schedule.ts";
import type { Issue, Place, Trip } from "./types.ts";

export const FALLBACK_GAS_PRICE = 3.5;

export type LegCost = { from: Place; to: Place; miles: number; price: number; cost: number };

export type Budget = {
  gas: number;
  lodging: number;
  food: number;
  total: number;
  nights: number;
  legs: LegCost[];
  notices: Issue[];
};

export function gasCost(miles: number, mpg: number, price: number): number {
  return (miles / mpg) * price;
}

export function budget(trip: Trip, plan: Schedule, livePrices?: Record<string, number>): Budget {
  const { costs } = trip;
  const missing = new Set<string>();

  const priceFor = (state: string): number => {
    if (costs.gasPrice !== "live") return costs.gasPrice;
    const live = livePrices?.[state];
    if (live !== undefined) return live;
    missing.add(state);
    return FALLBACK_GAS_PRICE;
  };

  const legs = plan.legs.map((leg) => {
    const price = priceFor(leg.from.state);
    const cost = gasCost(leg.miles, costs.mpg, price);
    return { from: leg.from, to: leg.to, miles: leg.miles, price, cost };
  });

  const lodgingByStop = new Map(trip.stops.map((s) => [s.id, s.lodgingPerNight]));
  const nightly = plan.days
    .slice(0, plan.days.length - 1)
    .map((d) => (d.stopId ? lodgingByStop.get(d.stopId) : undefined) ?? costs.lodgingPerNight);

  const gas = legs.reduce((sum, l) => sum + l.cost, 0);
  const lodging = nightly.reduce((sum, n) => sum + n, 0);
  const food = costs.foodPerDay * plan.days.length;

  const notices: Issue[] = [...missing].map((state) => ({
    level: "notice",
    code: "gas-fallback",
    message: `No live gas price for ${state}; using ${money(FALLBACK_GAS_PRICE)} a gallon.`,
  }));

  return { gas, lodging, food, total: gas + lodging + food, nights: nightly.length, legs, notices };
}
