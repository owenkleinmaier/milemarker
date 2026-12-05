// Opt-in: costs Anthropic credits. Needs the server running with ANTHROPIC_API_KEY (npm run server).
import { writeFileSync } from "node:fs";
import { ApiProvider, type Matrix } from "../web/src/api/apiProvider.ts";
import {
  runSuggest,
  type SuggestApiRequest,
  type SuggestForm,
  type SuggestResponse,
} from "../web/src/core/suggestLoop.ts";
import type { Place } from "../web/src/core/types.ts";

const BASE = process.env.MILEMARKER_API ?? "http://localhost:8000";

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
  return json;
}

const P = (name: string, lat: number, lon: number, state: string): Place => ({
  name,
  lat,
  lon,
  state,
});
const seattle = P("Seattle", 47.6038, -122.33, "WA");
const austin = P("Austin", 30.2711, -97.7437, "TX");
const chicago = P("Chicago", 41.8756, -87.6244, "IL");
const denver = P("Denver", 39.7392, -104.9849, "CO");
const boston = P("Boston", 42.3555, -71.0565, "MA");

const PROMPTS: SuggestForm[] = [
  {
    interests: "national parks and big trees",
    start: seattle,
    end: austin,
    startDate: "2027-06-01",
    endDate: "2027-06-21",
    maxDriveHoursPerDay: 7,
  },
  {
    interests: "blues music, barbecue and old diners",
    start: chicago,
    end: austin,
    startDate: "2027-04-10",
    endDate: "2027-04-20",
    maxDriveHoursPerDay: 6,
  },
  {
    interests: "hot springs and dark-sky stargazing",
    start: denver,
    end: denver,
    startDate: "2027-09-05",
    endDate: "2027-09-14",
    maxDriveHoursPerDay: 6,
  },
  {
    interests: "fall colors, small towns and covered bridges",
    start: boston,
    end: boston,
    startDate: "2027-10-02",
    endDate: "2027-10-08",
    maxDriveHoursPerDay: 5,
    budget: 1500,
  },
  {
    interests: "desert hikes and slot canyons",
    start: denver,
    end: austin,
    startDate: "2027-03-20",
    endDate: "2027-03-26",
    maxDriveHoursPerDay: 8,
  },
];

try {
  await fetch(`${BASE}/api/health`);
} catch {
  console.error(
    `No milemarker server at ${BASE}. Start it with npm run server (needs ANTHROPIC_API_KEY).`,
  );
  process.exit(1);
}

const client = (req: SuggestApiRequest) => post<SuggestResponse>("/api/suggest", req);
const provider = new ApiProvider((places) =>
  post<Matrix>("/api/matrix", { points: places.map(({ lat, lon }) => ({ lat, lon })) }),
);

let proposed = 0;
let notFound = 0;
let fits = 0;
let roundsTotal = 0;
const byReason: Record<string, number> = {};
const rows: string[] = [];

for (const form of PROMPTS) {
  try {
    const { rounds, best } = await runSuggest(form, client, provider);
    roundsTotal += rounds.length;
    for (const r of rounds) {
      proposed += r.response.accepted.length + r.response.rejected.length;
      for (const rej of r.response.rejected) {
        byReason[rej.code] = (byReason[rej.code] ?? 0) + 1;
        if (rej.code === "not-found") notFound++;
      }
    }
    const errors = best.plan.issues.filter((i) => i.level === "error");
    if (errors.length === 0) fits++;
    rows.push(
      `| ${form.interests} | ${rounds.length} | ${best.response.accepted.length} | ${errors.length ? errors.map((e) => e.code).join(", ") : "fits"} |`,
    );
  } catch (e) {
    rows.push(`| ${form.interests} | - | - | failed: ${(e as Error).message} |`);
  }
  console.log(rows.at(-1));
}

const summary = `# suggest eval

${PROMPTS.length} fixed prompts against ${BASE}, run ${new Date().toISOString().slice(0, 10)}. Drive times from the server matrix (OSRM, straight-line fallback).

- stops proposed (all rounds): ${proposed}
- geocode rate: ${proposed ? (((proposed - notFound) / proposed) * 100).toFixed(1) : "0"}% (${notFound} not found)
- rejections by reason: ${
  Object.entries(byReason)
    .map(([k, v]) => `${k} ${v}`)
    .join(", ") || "none"
}
- trips that fit: ${fits} / ${PROMPTS.length}
- average rounds: ${(roundsTotal / PROMPTS.length).toFixed(2)}

| prompt | rounds | stops | result |
|---|---|---|---|
${rows.join("\n")}
`;

writeFileSync(new URL("./suggest-summary.md", import.meta.url), summary);
console.log(summary);
