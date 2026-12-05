# Milemarker plan

US-only road trip planner. A pure TypeScript planner does all the math; a thin FastAPI gateway holds keys and talks to Nominatim, OSRM, EIA and Anthropic.

## Layout

```
web/                 vite + strict TS, vanilla DOM
  src/core/          pure planner: types, dates, drive, schedule, validate, budget, order, io, plan, suggestLoop
  src/api/           fetch client, ApiProvider (server -> OSRM)
  src/ui/            editor, day list, calendar, map, suggest form, theme.css
  test/              vitest unit + property + snapshot tests
  e2e/               puppeteer tests, server mocked with request interception
server/              python 3.12, fastapi, uv
  milemarker_server/ main, geocode, osrm, gas, suggest, llm, cache
  tests/             pytest, recorded responses in tests/fixtures (live tests: pytest -m live)
eval/                benchmark.ts (npm run eval), suggest.ts (npm run eval:suggest), summaries
```

## Decisions

- Planner is sync and pure. Providers are async and return a `DriveTable` with a sync `leg(from, to)`, so the network only happens before planning.
- `FixedMatrixProvider` keys legs by place name and looks up both directions. `StraightLineProvider` is haversine x 1.3 at 55 mph.
- A leg is a short hop only if `t <= min(shortHopHours, maxDriveHoursPerDay)`, so no day can ever exceed the max.
- Final leg as a short hop: driven on the evening of the last stop day, adds no day. With zero stops it becomes its own drive day.
- Nights: one per day except the last. A night after a stop day uses that stop's lodging override, else the default; after a drive day, the default.
- Late fix suggestions: "remove N stop days" (N = days late) and the smallest whole-hour max drive (current+1 to 10) that fits, found by re-running the scheduler.
- Input errors (days < 1, bad dates, max drive <= 0) stop planning: the plan has no days, only errors.
- Ordering: brute force up to 8 stops, nearest neighbour + 2-opt above. Ignores date windows.
- Suggest "reachable" rule: a stop is too far if `road(start, stop) + road(stop, end) > tripDays x maxDrive x 55 mph`, where road = haversine x 1.3. Trip days come from the date range.
- Outside US: the LLM's `state` is not one of the 50 states + DC, or Nominatim with `countrycodes=us` finds nothing while an unrestricted search does.
- Duplicates: same normalized name, or geocoded within 1 mile of a kept stop.
- Gas fallback order: state series -> PADD sub-region -> PADD -> US average -> $3.50 static.
- Tooling: Node 24 runs the eval scripts with native type stripping (no tsx). Biome for TS lint + format, ruff for Python, a plain `.githooks/pre-commit` (no husky).
- LLM model from `LLM_MODEL`, default `claude-haiku-5-5`.

## Open questions

- Biome is a dependency the prompt didn't list. Picked it because lint + format is required and it's one package.
- EIA series coverage needs a key to confirm; until then the mapping is built from EIA's published duoarea codes.

## Risks

- No API keys yet: suggest and gas run on fakes and recorded responses until `.env` exists.
- Public OSRM demo server is rate limited and can be slow; straight-line fallback with a notice.
- Nominatim 1 req/s makes suggest validation slow (~1 s per stop); cache helps on retries.
- Desktop is iCloud synced; node_modules/.venv churn could cause dataless-file stalls.
