import puppeteer, { type Browser, type HTTPRequest, type Page } from "puppeteer";
import { createServer, type ViteDevServer } from "vite";
import type { Place } from "../src/core/types.ts";

export const PLACES: Record<string, Place> = {
  seattle: { name: "Seattle", lat: 47.6062, lon: -122.3321, state: "WA" },
  austin: { name: "Austin", lat: 30.2672, lon: -97.7431, state: "TX" },
  "crater lake": { name: "Crater Lake National Park", lat: 42.9446, lon: -122.109, state: "OR" },
  yosemite: { name: "Yosemite National Park", lat: 37.8651, lon: -119.5383, state: "CA" },
  redwood: { name: "Redwood National Park", lat: 41.2132, lon: -124.0046, state: "CA" },
};

export type MockApi = (path: string, body: unknown) => unknown;

export type Harness = { browser: Browser; page: Page; server: ViteDevServer; url: string };

function defaultApi(path: string): unknown {
  if (path.startsWith("/api/geocode")) {
    const q = decodeURIComponent(path.split("q=")[1] ?? "").toLowerCase();
    const hit = Object.entries(PLACES).find(([key]) => q.includes(key));
    return { results: hit ? [hit[1]] : [] };
  }
  return { error: "not mocked" };
}

export async function startHarness(api: MockApi = defaultApi): Promise<Harness> {
  const server = await createServer({
    configFile: new URL("../vite.config.ts", import.meta.url).pathname,
    server: { port: 0 },
    logLevel: "silent",
  });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error("vite did not start");

  const browser = await puppeteer.launch({ headless: true });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.setRequestInterception(true);
  page.on("request", (req: HTTPRequest) => {
    const u = new URL(req.url());
    if (u.origin !== new URL(url).origin) return void req.respond({ status: 204, body: "" });
    if (!u.pathname.startsWith("/api/")) return void req.continue();
    const body = req.postData() ? JSON.parse(req.postData() ?? "null") : null;
    const out = api(u.pathname + u.search, body) ?? defaultApi(u.pathname + u.search);
    const status = typeof out === "object" && out !== null && "error" in out ? 502 : 200;
    void req.respond({ status, contentType: "application/json", body: JSON.stringify(out) });
  });
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  return { browser, page, server, url };
}

export async function stopHarness(h: Harness): Promise<void> {
  await h.browser.close();
  await h.server.close();
}

export async function pickPlace(page: Page, testId: string, query: string): Promise<void> {
  const input = `[data-testid="${testId}"]`;
  await page.click(input, { count: 3 });
  await page.type(input, query);
  const option = await page.waitForSelector(`${input} ~ .picker-results .picker-option`);
  await option?.click();
}

export async function setNumber(page: Page, selector: string, value: number): Promise<void> {
  await page.click(selector, { count: 3 });
  await page.type(selector, String(value));
}

export const dayTexts = (page: Page) =>
  page.$$eval('[data-testid="day"]', (days) => days.map((d) => d.textContent ?? ""));
