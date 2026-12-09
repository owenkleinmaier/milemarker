import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ElementHandle } from "puppeteer";
import { afterEach, beforeEach, expect, test } from "vitest";
import {
  dayTexts,
  type Harness,
  pickPlace,
  setNumber,
  startHarness,
  stopHarness,
} from "./harness.ts";

let h: Harness;
beforeEach(async () => {
  h = await startHarness();
});
afterEach(async () => {
  await stopHarness(h);
});

async function buildTrip(): Promise<void> {
  const { page } = h;
  await page.click('[data-testid="section-driving"] summary');
  await setNumber(page, '[data-testid="max-drive"]', 8);
  await page.$eval('[data-testid="start-date"]', (el) => {
    const input = el as HTMLInputElement;
    input.value = "2027-06-01";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await pickPlace(page, "start-place", "Seattle");
  await pickPlace(page, "end-place", "Austin");
  await pickPlace(page, "add-stop", "Crater Lake");
  await pickPlace(page, "add-stop", "Yosemite");
  await setNumber(page, '[data-testid="stop"]:first-child [data-testid="stop-days"]', 2);
}

test("build a trip and see the day list", async () => {
  await buildTrip();
  const days = await dayTexts(h.page);
  expect(days.length).toBeGreaterThan(5);
  expect(days[0]).toContain("Jun 1");
  expect(days.some((d) => d.includes("Crater Lake National Park · day 2 of 2"))).toBe(true);
  expect(days.at(-1)).toContain("Austin");
  const summary = await h.page.$eval('[data-testid="summary"]', (el) => el.textContent);
  expect(summary).toContain(`${days.length} days`);
  expect(summary).toContain("arrives");
});

test("export then import gives the same trip", async () => {
  const { page } = h;
  await buildTrip();
  const before = await dayTexts(page);

  const dir = mkdtempSync(join(tmpdir(), "milemarker-e2e-"));
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dir });
  await page.click('[data-testid="menu"]');
  await page.click('[data-testid="export"]');
  await expect
    .poll(() => readdirSync(dir), { timeout: 5000 })
    .toContain("new-trip.milemarker.json");
  const file = join(dir, "new-trip.milemarker.json");
  expect(JSON.parse(readFileSync(file, "utf8")).stops).toHaveLength(2);

  await page.click('[data-testid="menu"]');
  await page.click('[data-testid="new"]');
  expect(await dayTexts(page)).toEqual([]);

  const input = (await page.$(
    '[data-testid="import-file"]',
  )) as ElementHandle<HTMLInputElement> | null;
  await input?.uploadFile(file);
  await page.waitForSelector('[data-testid="day"]');
  expect(await dayTexts(page)).toEqual(before);
});

test("open in google maps sends the whole route in order", async () => {
  const { page } = h;
  await buildTrip();
  await page.evaluate(() => {
    (window as unknown as { opened: string[] }).opened = [];
    window.open = (url) => {
      (window as unknown as { opened: string[] }).opened.push(String(url));
      return null;
    };
  });
  await page.click('[data-testid="menu"]');
  await page.click('[data-testid="google-maps"]');
  const opened = await page.evaluate(() => (window as unknown as { opened: string[] }).opened);
  expect(opened).toHaveLength(1);
  const p = new URL(opened[0] ?? "").searchParams;
  expect(p.get("origin")).toBe("47.6062,-122.3321");
  expect(p.get("destination")).toBe("30.2672,-97.7431");
  expect(p.get("waypoints")?.split("|")).toHaveLength(2);
});

test("trips are saved and can be opened again, also after a reload", async () => {
  const { page } = h;
  await buildTrip();
  const before = await dayTexts(page);

  await page.click('[data-testid="menu"]');
  await page.click('[data-testid="new"]');
  expect(await dayTexts(page)).toEqual([]);
  await page.click('[data-testid="trips"]');
  const rows = await page.$$eval('[data-testid="trip-open"]', (els) =>
    els.map((e) => e.textContent),
  );
  expect(rows).toHaveLength(1);
  expect(rows[0]).toContain("2 stops");
  await page.click('[data-testid="trip-open"]');
  await page.waitForSelector('[data-testid="day"]');
  expect(await dayTexts(page)).toEqual(before);

  await page.reload();
  await page.waitForSelector('[data-testid="day"]');
  expect(await dayTexts(page)).toEqual(before);
});

test("at phone width nothing spills off the side and plan and itinerary switch", async () => {
  const { page } = h;
  await page.setViewport({ width: 390, height: 844 });
  await buildTrip();
  await page.click('[data-testid="view-trip"]');
  await page.waitForSelector('[data-testid="day"]', { visible: true });
  for (const tab of ["days", "calendar", "map", "budget"]) {
    await page.click(`[data-testid="tab-${tab}"]`);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width, tab).toBeLessThanOrEqual(390);
  }
  await page.click('[data-testid="view-plan"]');
  expect(await page.$('[data-testid="start-place"]').then((el) => el?.isVisible())).toBe(true);
});
