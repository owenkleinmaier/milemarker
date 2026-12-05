import { afterEach, beforeEach, expect, test } from "vitest";
import { dayTexts, type Harness, PLACES, pickPlace, startHarness, stopHarness } from "./harness.ts";

let h: Harness;
const bodies: Record<string, unknown>[] = [];

beforeEach(async () => {
  bodies.length = 0;
  h = await startHarness((path, body) => {
    if (path !== "/api/suggest") return undefined;
    bodies.push(body as Record<string, unknown>);
    return {
      accepted: [
        {
          name: "Crater Lake",
          state: "OR",
          days: 1,
          reason: "deep blue lake",
          place: PLACES["crater lake"],
        },
      ],
      rejected: [],
    };
  });
});
afterEach(async () => {
  await stopHarness(h);
});

test("suggest a stop for the current trip and add it", async () => {
  const { page } = h;
  await pickPlace(page, "start-place", "Seattle");
  await pickPlace(page, "end-place", "Austin");
  await pickPlace(page, "add-stop", "Yosemite");
  await page.click('[data-testid="suggest-stop"]');
  await page.type('[data-testid="add-stop-interests"]', "a lake");
  await page.click('[data-testid="add-stop-go"]');
  await page.waitForSelector('[data-testid="candidate"]');
  const text = await page.$eval('[data-testid="candidate"]', (e) => e.textContent);
  expect(text).toContain("deep blue lake");
  expect(text).toMatch(/still fits|late|day/);
  expect(bodies[0]?.existing).toEqual([
    expect.objectContaining({ name: PLACES.yosemite?.name, days: 1 }),
  ]);

  await page.click('[data-testid="candidate-add"]');
  await page.click('[data-testid="modal-close"]');
  const stops = await page.$$eval('[data-testid="stop"]', (els) => els.map((e) => e.textContent));
  expect(stops).toHaveLength(2);
  expect(stops[0]).toContain("Crater Lake");
  const marks = await page.$$eval('[data-testid="stop"]', (els) =>
    els.map((e) => e.querySelector('[data-testid="ai-mark"]') !== null),
  );
  expect(marks).toEqual([true, false]);
  expect((await dayTexts(page)).some((d) => d.includes("Crater Lake"))).toBe(true);
});
