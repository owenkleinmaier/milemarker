import type { Leg, Place } from "./types.ts";

export interface DriveTable {
  leg(from: Place, to: Place): Leg;
  notice?: string;
}

export interface DriveTimeProvider {
  table(places: Place[]): Promise<DriveTable>;
}

export class NoRouteError extends Error {
  constructor(from: Place, to: Place) {
    super(`No drive route found from ${from.name} to ${to.name}.`);
  }
}

const EARTH_RADIUS_MILES = 3958.8;
export const ROAD_FACTOR = 1.3;
export const STRAIGHT_LINE_MPH = 55;
const FIXED_MPH = 50;

export function haversineMiles(a: Place, b: Place): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.sqrt(h));
}

export function roadMiles(a: Place, b: Place): number {
  return haversineMiles(a, b) * ROAD_FACTOR;
}

export class StraightLineProvider implements DriveTable, DriveTimeProvider {
  leg(from: Place, to: Place): Leg {
    const miles = roadMiles(from, to);
    return { miles, hours: miles / STRAIGHT_LINE_MPH };
  }

  async table(_places: Place[]): Promise<DriveTable> {
    return this;
  }
}

// hours keyed "From>To" by place name; either direction works
export class FixedMatrixProvider implements DriveTable, DriveTimeProvider {
  private readonly hours: Record<string, number>;

  constructor(hours: Record<string, number>) {
    this.hours = hours;
  }

  leg(from: Place, to: Place): Leg {
    if (from.name === to.name) return { hours: 0, miles: 0 };
    const h = this.hours[`${from.name}>${to.name}`] ?? this.hours[`${to.name}>${from.name}`];
    if (h === undefined) throw new NoRouteError(from, to);
    return { hours: h, miles: h * FIXED_MPH };
  }

  async table(_places: Place[]): Promise<DriveTable> {
    return this;
  }
}
