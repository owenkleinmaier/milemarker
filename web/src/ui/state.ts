import type { Place, Trip } from "../core/types.ts";

export type Draft = Omit<Trip, "start" | "end"> & { start?: Place; end?: Place; loop: boolean };

const STORAGE_KEY = "milemarker.draft";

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

export function saveDraft(draft: Draft): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
}

export function loadDraft(): Draft {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...emptyDraft(), ...(JSON.parse(raw) as Draft) } : emptyDraft();
  } catch {
    return emptyDraft();
  }
}
