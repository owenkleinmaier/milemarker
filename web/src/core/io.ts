import { isDate } from "./dates.ts";
import type { Place, Stop, Trip } from "./types.ts";

type Obj = Record<string, unknown>;
type Describe = (field: string, problem: string) => string;

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const topLevel: Describe = (field, problem) =>
  problem === "is missing" ? `Trip is missing '${field}'` : `'${field}' ${problem}`;
const inStop =
  (n: number): Describe =>
  (field, problem) =>
    problem === "is missing"
      ? `Stop ${n} is missing '${field}'`
      : `Stop ${n} '${field}' ${problem}`;

export function exportFileName(trip: Trip): string {
  const slug = trip.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${slug || "trip"}.milemarker.json`;
}

export function exportTrip(trip: Trip): string {
  return JSON.stringify(trip, null, 2);
}

export function importTrip(text: string): Trip {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("File is not valid JSON");
  }
  if (!isObj(raw)) throw new Error("File is not a trip object");
  if (raw.version === undefined) throw new Error("File has no trip version");
  if (raw.version !== 1) throw new Error(`Unsupported trip version ${String(raw.version)}`);
  return readTrip(new Reader(raw, topLevel));
}

class Reader {
  private readonly obj: Obj;
  private readonly describe: Describe;
  private readonly prefix: string;

  constructor(obj: Obj, describe: Describe, prefix = "") {
    this.obj = obj;
    this.describe = describe;
    this.prefix = prefix;
  }

  fail(field: string, problem: string): never {
    throw new Error(this.describe(this.prefix + field, problem));
  }

  has(field: string): boolean {
    return this.obj[field] !== undefined;
  }

  any(field: string): unknown {
    const v = this.obj[field];
    return v === undefined ? this.fail(field, "is missing") : v;
  }

  str(field: string): string {
    const v = this.any(field);
    return typeof v === "string" ? v : this.fail(field, "must be text");
  }

  num(field: string): number {
    const v = this.any(field);
    return isNum(v) ? v : this.fail(field, "must be a number");
  }

  bool(field: string): boolean {
    const v = this.any(field);
    return typeof v === "boolean" ? v : this.fail(field, "must be true or false");
  }

  date(field: string): string {
    const v = this.any(field);
    return isDate(v) ? v : this.fail(field, "must be a YYYY-MM-DD date");
  }

  child(field: string): Reader {
    const v = this.any(field);
    if (!isObj(v)) this.fail(field, "must be an object");
    return new Reader(v, this.describe, `${this.prefix}${field}.`);
  }
}

function readPlace(r: Reader): Place {
  return { name: r.str("name"), lat: r.num("lat"), lon: r.num("lon"), state: r.str("state") };
}

function readStop(raw: unknown, index: number): Stop {
  if (!isObj(raw)) throw new Error(`Stop ${index + 1} is not an object`);
  const r = new Reader(raw, inStop(index + 1));
  const stop: Stop = { id: r.str("id"), place: readPlace(r.child("place")), days: r.num("days") };
  if (r.has("earliest")) stop.earliest = r.date("earliest");
  if (r.has("latest")) stop.latest = r.date("latest");
  if (r.has("lodgingPerNight")) stop.lodgingPerNight = r.num("lodgingPerNight");
  if (r.has("note")) stop.note = r.str("note");
  if (r.has("suggested")) stop.suggested = r.bool("suggested");
  return stop;
}

function readTrip(r: Reader): Trip {
  const stops = r.any("stops");
  if (!Array.isArray(stops)) r.fail("stops", "must be a list");
  const orderMode = r.str("orderMode");
  if (orderMode !== "manual" && orderMode !== "optimized") {
    r.fail("orderMode", 'must be "manual" or "optimized"');
  }
  const rules = r.child("rules");
  const costs = r.child("costs");
  const rawGas = costs.any("gasPrice");
  const gasPrice =
    rawGas === "live" || isNum(rawGas)
      ? rawGas
      : costs.fail("gasPrice", 'must be a number or "live"');

  const trip: Trip = {
    version: 1,
    id: r.str("id"),
    name: r.str("name"),
    startDate: r.date("startDate"),
    start: readPlace(r.child("start")),
    end: readPlace(r.child("end")),
    stops: stops.map(readStop),
    orderMode,
    rules: {
      maxDriveHoursPerDay: rules.num("maxDriveHoursPerDay"),
      shortHopHours: rules.num("shortHopHours"),
    },
    costs: {
      gasPrice,
      mpg: costs.num("mpg"),
      lodgingPerNight: costs.num("lodgingPerNight"),
      foodPerDay: costs.num("foodPerDay"),
    },
  };
  if (r.has("arriveBy")) trip.arriveBy = r.date("arriveBy");
  if (r.has("budget")) trip.budget = r.num("budget");
  return trip;
}
