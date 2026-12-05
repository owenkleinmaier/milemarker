import { describe, expect, test } from "vitest";
import {
  deleteTrip,
  emptyDraft,
  listTrips,
  loadDraft,
  openTrip,
  saveDraft,
} from "../src/ui/state.ts";

class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length() {
    return this.data.size;
  }
  clear() {
    this.data.clear();
  }
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  key(i: number) {
    return [...this.data.keys()][i] ?? null;
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

const place = (name: string) => ({ name, lat: 1, lon: 1, state: "TX" });

const trip = (name: string) => ({ ...emptyDraft(), name, start: place("Austin") });

describe("saved trips", () => {
  test("every saved trip is listed, newest first", () => {
    const store = new MemoryStorage();
    saveDraft(trip("Oregon coast"), store, new Date("2026-12-01T10:00:00Z"));
    saveDraft(trip("Texas loop"), store, new Date("2026-12-02T10:00:00Z"));
    expect(listTrips(store).map((t) => t.name)).toEqual(["Texas loop", "Oregon coast"]);
  });

  test("saving the same trip again updates it instead of adding a copy", () => {
    const store = new MemoryStorage();
    const draft = trip("Oregon coast");
    saveDraft(draft, store);
    saveDraft({ ...draft, name: "Oregon coast v2" }, store);
    expect(listTrips(store).map((t) => t.name)).toEqual(["Oregon coast v2"]);
  });

  test("an untouched new trip isn't saved", () => {
    const store = new MemoryStorage();
    saveDraft(emptyDraft(), store);
    expect(listTrips(store)).toEqual([]);
  });

  test("reload comes back to the trip you were on", () => {
    const store = new MemoryStorage();
    const a = trip("A");
    const b = trip("B");
    saveDraft(a, store);
    saveDraft(b, store);
    expect(openTrip(a.id, store)?.name).toBe("A");
    expect(loadDraft(store).name).toBe("A");
  });

  test("deleting a trip removes it, and the current one falls back to an empty draft", () => {
    const store = new MemoryStorage();
    const a = trip("A");
    saveDraft(a, store);
    deleteTrip(a.id, store);
    expect(listTrips(store)).toEqual([]);
    expect(loadDraft(store).name).toBe("New trip");
  });

  test("the old single-draft key is kept as a saved trip", () => {
    const store = new MemoryStorage();
    store.setItem("milemarker.draft", JSON.stringify(trip("Old trip")));
    expect(loadDraft(store).name).toBe("Old trip");
    expect(listTrips(store).map((t) => t.name)).toEqual(["Old trip"]);
  });

  test("list entries say how many stops and when they start", () => {
    const store = new MemoryStorage();
    saveDraft({ ...trip("A"), startDate: "2027-06-01" }, store);
    expect(listTrips(store)[0]).toMatchObject({ name: "A", stops: 0, startDate: "2027-06-01" });
  });
});
