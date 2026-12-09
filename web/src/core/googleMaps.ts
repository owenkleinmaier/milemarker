import type { Place } from "./types.ts";

// google maps links take at most 9 waypoints (3 in mobile browsers)
export const MAX_GOOGLE_STOPS = 9;

const point = (p: Place) => `${p.name}, ${p.state}`;

export function googleMapsUrl(start: Place, stops: Place[], end: Place): string | null {
  if (stops.length > MAX_GOOGLE_STOPS) return null;
  const params = new URLSearchParams({
    api: "1",
    origin: point(start),
    destination: point(end),
    travelmode: "driving",
  });
  if (stops.length > 0) params.set("waypoints", stops.map(point).join("|"));
  return `https://www.google.com/maps/dir/?${params}`;
}
