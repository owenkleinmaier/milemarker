import { afterEach, beforeEach, expect, test } from "vitest";
import { dayTexts, type Harness, PLACES, pickPlace, startHarness, stopHarness } from "./harness.ts";

let h: Harness;
const suggestBodies: unknown[] = [];

beforeEach(async () => {
  suggestBodies.length = 0;
  h = await startHarness((path, body) => {
    if (path !== "/api/suggest") return undefined;
    suggestBodies.push(body);
    return {
      accepted: [
        { name: "Yosemite", state: "CA", days: 2, reason: "granite walls", place: PLACES.yosemite },
        {
          name: "Crater Lake",
          state: "OR",
          days: 1,
          reason: "deep blue lake",
          place: PLACES["crater lake"],
        },
      ],
      rejected: [
        {
          name: "Banff National Park",
          state: "AB",
          reason: "x",
          code: "outside-us",
          why: "Banff National Park is outside the US.",
        },
      ],
    };
  });
});
afterEach(async () => {
  await stopHarness(h);
});

async function setDate(testId: string, value: string) {
  await h.page.$eval(
    `[data-testid="${testId}"]`,
    (el, v) => {
      const input = el as HTMLInputElement;
      input.value = v;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    },
    value,
  );
}

test("suggest a trip in the modal, then it opens in the plan", async () => {
  const { page } = h;
  await page.click('[data-testid="suggest"]');
  await page.type('[data-testid="suggest-interests"]', "national parks");
  await pickPlace(page, "suggest-start", "Seattle");
  await pickPlace(page, "suggest-end", "Austin");
  await setDate("suggest-start-date", "2027-06-01");
  await setDate("suggest-end-date", "2027-06-20");
  await page.click('[data-testid="suggest-go"]');

  await page.waitForSelector('[data-testid="open-in-editor"]');
  const accepted = await page.$$eval('[data-testid="suggest-accepted"]', (els) =>
    els.map((e) => e.textContent),
  );
  expect(accepted).toHaveLength(2);
  expect(accepted[0]).toContain("granite walls");
  const rejected = await page.$eval('[data-testid="suggest-rejected"]', (e) => e.textContent);
  expect(rejected).toContain("outside the US");
  const status = await page.$eval('[data-testid="suggest-status"]', (e) => e.textContent);
  expect(status).toContain("fits");
  expect(suggestBodies).toHaveLength(1);
  expect(suggestBodies[0]).toHaveProperty("baseline.dayCost", 165);

  await page.click('[data-testid="open-in-editor"]');
  await page.waitForSelector('[data-testid="suggest-modal"]', { hidden: true });
  await page.waitForSelector('[data-testid="day"]');
  expect(await page.$$('[data-testid="stop"]')).toHaveLength(2);
  const optimized = await page.$eval('[data-testid="order-optimized"]', (e) => e.className);
  expect(optimized).toContain("active");
  const days = await dayTexts(page);
  expect(days.findIndex((d) => d.includes("Crater Lake"))).toBeLessThan(
    days.findIndex((d) => d.includes("Yosemite")),
  );
});
