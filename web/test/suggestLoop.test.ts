import { describe, expect, test } from "vitest";
import { StraightLineProvider } from "../src/core/drive.ts";
import { planTrip } from "../src/core/plan.ts";
import {
  draftTripFromSuggestion,
  runSuggest,
  type SuggestApiRequest,
  type SuggestForm,
  type SuggestResponse,
} from "../src/core/suggestLoop.ts";
import type { Place } from "../src/core/types.ts";

const seattle: Place = { name: "Seattle", lat: 47.6, lon: -122.33, state: "WA" };
const austin: Place = { name: "Austin", lat: 30.27, lon: -97.74, state: "TX" };
const parks: Record<string, Place> = {
  Olympic: { name: "Olympic National Park", lat: 47.8, lon: -123.6, state: "WA" },
  "Crater Lake": { name: "Crater Lake National Park", lat: 42.94, lon: -122.11, state: "OR" },
  Yosemite: { name: "Yosemite National Park", lat: 37.86, lon: -119.54, state: "CA" },
};

const form = (overrides: Partial<SuggestForm> = {}): SuggestForm => ({
  interests: "parks",
  start: seattle,
  end: austin,
  startDate: "2027-06-01",
  endDate: "2027-06-14",
  maxDriveHoursPerDay: 8,
  ...overrides,
});

const answer = (days: number): SuggestResponse => ({
  accepted: Object.entries(parks).map(([name, place]) => ({
    name,
    state: place.state,
    days,
    reason: `see ${name}`,
    place,
  })),
  rejected: [
    { name: "Banff", state: "AB", reason: "x", code: "outside-us", why: "outside the US" },
  ],
});

function fakeClient(answers: SuggestResponse[]) {
  const calls: SuggestApiRequest[] = [];
  const client = async (req: SuggestApiRequest) => {
    calls.push(req);
    return answers[Math.min(calls.length - 1, answers.length - 1)] ?? answer(1);
  };
  return { calls, client };
}

const provider = new StraightLineProvider();

describe("suggest loop", () => {
  test("a fitting first answer stops after one round", async () => {
    const { calls, client } = fakeClient([answer(1)]);
    const out = await runSuggest(form(), client, provider);
    expect(calls).toHaveLength(1);
    expect(out.rounds).toHaveLength(1);
    expect(out.best.plan.issues.filter((i) => i.level === "error")).toEqual([]);
  });

  test("errors go back with the previous stops, then it fits", async () => {
    const { calls, client } = fakeClient([answer(6), answer(1)]);
    const out = await runSuggest(form(), client, provider);
    expect(out.rounds).toHaveLength(2);
    expect(calls[1]?.previous?.stops.map((s) => s.days)).toEqual([6, 6, 6]);
    expect(calls[1]?.previous?.problems[0]).toMatch(/late/);
    expect(out.best.round).toBe(2);
  });

  test("an LLM that never fixes the problem stops at 2 rounds with the closest plan", async () => {
    const { calls, client } = fakeClient([answer(5), answer(4), answer(6)]);
    const out = await runSuggest(form(), client, provider);
    expect(calls).toHaveLength(2);
    expect(out.rounds).toHaveLength(2);
    expect(out.best.round).toBe(2);
    expect(out.best.plan.issues.some((i) => i.code === "late")).toBe(true);
  });

  test("every request carries the no-stop baseline", async () => {
    const { calls, client } = fakeClient([answer(6), answer(1)]);
    await runSuggest(form({ budget: 3000 }), client, provider);
    const empty = draftTripFromSuggestion(form(), []);
    const plan = planTrip(empty, await provider.table([seattle, austin]));
    const expected = {
      days: plan.schedule?.days.length,
      cost: plan.budget?.total,
      dayCost: 165,
    };
    expect(calls.map((c) => c.baseline)).toEqual([expected, expected]);
  });

  test("draft trip is optimized and arrives by the end date", () => {
    const trip = draftTripFromSuggestion(form({ budget: 3000 }), answer(2).accepted);
    expect(trip.orderMode).toBe("optimized");
    expect(trip.arriveBy).toBe("2027-06-14");
    expect(trip.budget).toBe(3000);
    expect(trip.stops.map((s) => s.note)).toEqual([
      "see Olympic",
      "see Crater Lake",
      "see Yosemite",
    ]);
  });

  test("loop trip ends where it starts", () => {
    const trip = draftTripFromSuggestion(form({ end: seattle }), []);
    expect(trip.end).toEqual(seattle);
  });
});

describe("suggest loop, review 2", () => {
  const allRejected: SuggestResponse = {
    accepted: [],
    rejected: ["Banff", "Jasper", "Yoho"].map((name) => ({
      name,
      state: "AB",
      reason: "x",
      code: "outside-us" as const,
      why: `${name} is outside the US.`,
    })),
  };

  test("zero usable stops is not a fit", async () => {
    const { calls, client } = fakeClient([allRejected, answer(1)]);
    const out = await runSuggest(form(), client, provider);
    expect(calls).toHaveLength(2);
    expect(out.rounds[0]?.plan.issues.map((i) => i.code)).toContain("no-stops");
    expect(out.best.response.accepted.length).toBeGreaterThan(0);
  });

  test("server rejections are sent back to the model", async () => {
    const { calls, client } = fakeClient([allRejected, answer(1)]);
    await runSuggest(form(), client, provider);
    expect(calls[1]?.previous?.problems.join(" ")).toContain("Banff is outside the US.");
  });

  test("the straight-line fallback notice shows on the round", async () => {
    const fallback = {
      table: async () => ({
        leg: (x: Place, y: Place) => provider.leg(x, y),
        notice: "Road routing is unavailable right now. Using straight-line estimates.",
      }),
    };
    const { client } = fakeClient([answer(1)]);
    const out = await runSuggest(form(), client, fallback);
    expect(out.best.plan.issues.some((i) => i.code === "straight-line")).toBe(true);
  });

  test("problems sent back stay within the server's limits", async () => {
    const { calls, client } = fakeClient([allRejected, allRejected, allRejected]);
    await runSuggest(form(), client, provider);
    for (const c of calls.slice(1)) {
      expect(c.previous?.problems.length).toBeLessThanOrEqual(20);
      for (const p of c.previous?.problems ?? []) expect(p.length).toBeLessThanOrEqual(500);
    }
  });
});

test("stops in a suggested trip are marked as suggested", () => {
  const trip = draftTripFromSuggestion(form(), answer(1).accepted);
  expect(trip.stops.every((s) => s.suggested === true)).toBe(true);
});
