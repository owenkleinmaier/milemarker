import { describe, expect, test } from "vitest";
import { googleMapsUrl, MAX_GOOGLE_STOPS } from "../src/core/googleMaps.ts";
import type { Place } from "../src/core/types.ts";

const at = (name: string, lat: number, lon: number): Place => ({ name, lat, lon, state: "XX" });
const seattle = at("Seattle", 47.6062, -122.3321);
const crater = at("Crater Lake", 42.9446, -122.109);
const yosemite = at("Yosemite", 37.8651, -119.5383);
const austin = at("Austin", 30.2672, -97.7431);

const params = (url: string) => new URL(url).searchParams;

describe("google maps link", () => {
  test("the whole trip in order, by coordinates, driving", () => {
    const url = googleMapsUrl(seattle, [crater, yosemite], austin);
    expect(url).not.toBeNull();
    expect(url?.startsWith("https://www.google.com/maps/dir/?api=1&")).toBe(true);
    const p = params(url ?? "");
    expect(p.get("origin")).toBe("47.6062,-122.3321");
    expect(p.get("waypoints")).toBe("42.9446,-122.109|37.8651,-119.5383");
    expect(p.get("destination")).toBe("30.2672,-97.7431");
    expect(p.get("travelmode")).toBe("driving");
  });

  test("commas and pipes are encoded", () => {
    const url = googleMapsUrl(seattle, [crater, yosemite], austin) ?? "";
    expect(url).toContain("%2C");
    expect(url).toContain("%7C");
    expect(url).not.toContain("|");
  });

  test("no stops means no waypoints", () => {
    const p = params(googleMapsUrl(seattle, [], austin) ?? "");
    expect(p.has("waypoints")).toBe(false);
    expect(p.get("origin")).toBe("47.6062,-122.3321");
  });

  test("nine stops fit, ten do not", () => {
    expect(MAX_GOOGLE_STOPS).toBe(9);
    expect(googleMapsUrl(seattle, Array(9).fill(crater), austin)).not.toBeNull();
    expect(googleMapsUrl(seattle, Array(10).fill(crater), austin)).toBeNull();
  });
});
