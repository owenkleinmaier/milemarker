import type { SuggestApiRequest, SuggestResponse } from "../core/suggestLoop.ts";
import type { Place } from "../core/types.ts";
import type { Matrix } from "./apiProvider.ts";

export class ApiError extends Error {}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError("Can't reach the milemarker server.");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const detail =
      typeof body === "object" && body !== null && "error" in body ? String(body.error) : "";
    throw new ApiError(detail || `Server error ${res.status}`);
  }
  return body as T;
}

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

const coords = (places: Place[]) => places.map((p) => ({ lat: p.lat, lon: p.lon }));

export const api = {
  geocode: (q: string) => call<{ results: Place[] }>(`/api/geocode?q=${encodeURIComponent(q)}`),
  matrix: (places: Place[]) => call<Matrix>("/api/matrix", post({ points: coords(places) })),
  route: (places: Place[]) =>
    call<{ geometry: [number, number][]; legMiles: number[] }>(
      "/api/route",
      post({ points: coords(places) }),
    ),
  gasPrices: () =>
    call<{ prices: Record<string, { price: number; source: string; asOf: string }> }>(
      "/api/gas-prices",
    ),
  suggest: (req: SuggestApiRequest) => call<SuggestResponse>("/api/suggest", post(req)),
};
