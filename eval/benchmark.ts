import { writeFileSync } from "node:fs";
import { StraightLineProvider } from "../web/src/core/drive.ts";
import { bruteForceOrder, heuristicOrder, routeHours } from "../web/src/core/order.ts";
import type { Place, Stop } from "../web/src/core/types.ts";

const SEED = 629;
const TRIPS = 200;
const TIMING_RUNS = 50;

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(SEED);
const between = (lo: number, hi: number) => lo + rand() * (hi - lo);
const randomPlace = (name: string): Place => ({
  name,
  lat: between(25, 49),
  lon: between(-124, -67),
  state: "XX",
});
const randomStops = (n: number): Stop[] =>
  Array.from({ length: n }, (_, i) => ({ id: `s${i}`, place: randomPlace(`s${i}`), days: 1 }));

const table = new StraightLineProvider();
const pct = (a: number, b: number) => ((a - b) / b) * 100;

type Row = { n: number; manual: number; brute: number; heuristic: number };
const rows: Row[] = [];
for (let t = 0; t < TRIPS; t++) {
  const n = 5 + Math.floor(rand() * 4);
  const start = randomPlace("start");
  const end = rand() < 0.25 ? start : randomPlace("end");
  const stops = randomStops(n);
  const cost = (s: Stop[]) => routeHours(start, s, end, table);
  rows.push({
    n,
    manual: cost(stops),
    brute: cost(bruteForceOrder(start, stops, end, table)),
    heuristic: cost(heuristicOrder(start, stops, end, table)),
  });
}

function timeMs(n: number, order: typeof bruteForceOrder): number {
  const start = randomPlace("start");
  const end = randomPlace("end");
  const cases = Array.from({ length: TIMING_RUNS }, () => randomStops(n));
  const t0 = performance.now();
  for (const stops of cases) order(start, stops, end, table);
  return (performance.now() - t0) / TIMING_RUNS;
}

const gaps = rows.map((r) => pct(r.heuristic, r.brute));
const matches = gaps.filter((g) => g < 1e-6).length;
const saved = rows.map((r) => r.manual - r.brute);
const savedPct = rows.map((r) => (r.manual - r.brute) / r.manual * 100);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const fmt = (x: number, d = 2) => x.toFixed(d);

const timing = {
  brute8: timeMs(8, bruteForceOrder),
  heur8: timeMs(8, heuristicOrder),
  heur15: timeMs(15, heuristicOrder),
};

const byN = [5, 6, 7, 8].map((n) => {
  const sub = rows.filter((r) => r.n === n);
  const subGaps = sub.map((r) => pct(r.heuristic, r.brute));
  return `| ${n} | ${sub.length} | ${subGaps.filter((g) => g < 1e-6).length} | ${fmt(mean(subGaps))}% | ${fmt(Math.max(...subGaps))}% |`;
});

const summary = `# ordering eval

${TRIPS} random trips, seed ${SEED}, 5 to 8 stops, places uniform in the lower-48 box, straight-line drive times (haversine x 1.3 at 55 mph). A quarter are loops. Manual order is the random generation order.

## heuristic (nearest neighbour + 2-opt) vs brute force

- matches optimal: ${matches} / ${TRIPS} (${fmt((matches / TRIPS) * 100, 1)}%)
- mean above optimal: ${fmt(mean(gaps))}%
- worst above optimal: ${fmt(Math.max(...gaps))}%

| stops | trips | matches | mean gap | worst gap |
|---|---|---|---|---|
${byN.join("\n")}

## optimized vs manual

- mean drive hours saved: ${fmt(mean(saved), 1)} h per trip (${fmt(mean(savedPct), 1)}%)
- total saved over ${TRIPS} trips: ${fmt(saved.reduce((a, b) => a + b, 0), 0)} h

## timing (mean of ${TIMING_RUNS} runs, ${process.version}, ${process.platform}/${process.arch})

| stops | brute force | heuristic |
|---|---|---|
| 8 | ${fmt(timing.brute8)} ms | ${fmt(timing.heur8, 3)} ms |
| 15 | not run (15! orders) | ${fmt(timing.heur15, 3)} ms |
`;

writeFileSync(new URL("./summary.md", import.meta.url), summary);
console.log(summary);
