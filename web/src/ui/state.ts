import type { Place, Trip } from "../core/types.ts";

export type Draft = Omit<Trip, "start" | "end"> & { start?: Place; end?: Place; loop: boolean };

const TRIPS_KEY = "milemarker.trips";
const CURRENT_KEY = "milemarker.current";
const OLD_KEY = "milemarker.draft";

export const newId = () => crypto.randomUUID();

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function emptyDraft(): Draft {
  return {
    version: 1,
    id: newId(),
    name: "New trip",
    startDate: today(),
    loop: false,
    stops: [],
    orderMode: "manual",
    rules: { maxDriveHoursPerDay: 6, shortHopHours: 3 },
    costs: { gasPrice: 3.5, mpg: 30, lodgingPerNight: 120, foodPerDay: 45 },
  };
}

export function toTrip(draft: Draft): Trip | null {
  const { loop, start, end, ...rest } = draft;
  const finish = loop ? start : end;
  if (!start || !finish) return null;
  return { ...rest, start, end: finish };
}

export function fromTrip(trip: Trip): Draft {
  const loop = trip.start.lat === trip.end.lat && trip.start.lon === trip.end.lon;
  return { ...trip, loop };
}

type Saved = { draft: Draft; updatedAt: string };
export type TripSummary = {
  id: string;
  name: string;
  startDate: string;
  stops: number;
  updatedAt: string;
};

function readAll(store: Storage): Record<string, Saved> {
  try {
    const raw = store.getItem(TRIPS_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, Saved>) : {};
    const old = store.getItem(OLD_KEY);
    if (old) {
      const draft = JSON.parse(old) as Draft;
      all[draft.id] ??= { draft, updatedAt: new Date(0).toISOString() };
      store.setItem(TRIPS_KEY, JSON.stringify(all));
      store.setItem(CURRENT_KEY, draft.id);
      store.removeItem(OLD_KEY);
    }
    return all;
  } catch {
    return {};
  }
}

const touched = (d: Draft) => Boolean(d.start || d.end || d.stops.length);

export function saveDraft(draft: Draft, store: Storage = localStorage, now = new Date()): void {
  store.setItem(CURRENT_KEY, draft.id);
  if (!touched(draft)) return;
  const all = readAll(store);
  all[draft.id] = { draft, updatedAt: now.toISOString() };
  store.setItem(TRIPS_KEY, JSON.stringify(all));
}

export function listTrips(store: Storage = localStorage): TripSummary[] {
  return Object.values(readAll(store))
    .map(({ draft, updatedAt }) => ({
      id: draft.id,
      name: draft.name,
      startDate: draft.startDate,
      stops: draft.stops.length,
      updatedAt,
    }))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function openTrip(id: string, store: Storage = localStorage): Draft | undefined {
  const saved = readAll(store)[id];
  if (!saved) return undefined;
  store.setItem(CURRENT_KEY, id);
  return { ...emptyDraft(), ...saved.draft };
}

export function deleteTrip(id: string, store: Storage = localStorage): void {
  const all = readAll(store);
  delete all[id];
  store.setItem(TRIPS_KEY, JSON.stringify(all));
}

export function loadDraft(store: Storage = localStorage): Draft {
  readAll(store); // moves an old single draft into the list first
  const id = store.getItem(CURRENT_KEY);
  return (id && openTrip(id, store)) || emptyDraft();
}
