# milemarker

Plan US road trips around constraints. Give it stops, days at each, and a max drive time per day, and it lays the trip out day by day with a calendar, a map, a budget, and plain-English errors when it doesn't fit. Or give it interests and dates, and an LLM proposes stops that the same planner checks.

All planning (dates, schedule, validation, budget, stop order, import/export) is pure TypeScript in `web/src/core`. The Python server is a thin gateway that holds API keys and talks to Nominatim, OSRM, EIA and Anthropic.

## setup

Needs Node 24+ and [uv](https://docs.astral.sh/uv/).

```bash
cp .env.example .env
```

Put `ANTHROPIC_API_KEY` (suggest mode) and `EIA_API_KEY` (live gas prices, free at eia.gov/opendata) in `.env`. Everything else works without them.

```bash
npm --prefix web install
```

```bash
cd server && uv sync
```

## run

```bash
npm run server
```

```bash
npm run dev
```

Open http://localhost:5173. The web app proxies `/api` to the server on :8000.

## test

```bash
npm test
```

Runs vitest (unit, property, snapshot) and pytest (recorded upstream responses, no network).

```bash
npm run e2e
```

Puppeteer against the dev server with `/api` mocked.

```bash
npm run eval
```

Ordering benchmark, writes `eval/summary.md`.

```bash
npm run eval:suggest
```

Opt-in and costs credits: 5 fixed prompts through the real suggest loop. Needs the server running with a key. Writes `eval/suggest-summary.md`.

Live upstream tests are opt-in: `cd server && uv run pytest -m live`.

## demo checklist

1. `npm run server` and `npm run dev`, open http://localhost:5173.
2. **import** `examples/worked-example.milemarker.json`. The day list shows 13 days ending Jun 13, with the error pinned on top: one day late, remove 1 stop day or raise max driving to 8 hours. Set max drive to 8 and it fits.
3. **import** `examples/pacific-coast.milemarker.json`. Drive times come from OSRM (a notice appears if the server falls back to straight-line). The days tab has the map beside it: click a drive day to zoom to that leg, a stop day to zoom to the stop, and the same day again to zoom back out. Check the calendar (colored by stop, drive days hatched) and the budget.
4. Click **optimized** on the stops card. The order and total drive hours change; any date window it breaks shows as a warning.
5. Tick **live gas prices**. The budget re-prices each leg by its starting state, and the budget tab shows the price per gallon for each leg.
6. **import** `examples/impossible.milemarker.json`: late, over budget and a date-window warning at once.
7. **export**, **new**, then **import** the exported file. Same trip back.
8. **suggest a trip** in the header: "national parks and big trees", Seattle to Austin, Jun 1 to Jun 21, 7 h/day. Watch the rounds, accepted stops with reasons, rejections with why, then **open in editor**.
9. On that trip, **suggest a stop** in the stops card: "a hot spring". Each suggestion shows whether the trip still fits; **add** one.
10. **trips** in the header lists every trip you've worked on. Open the Pacific coast one again; reload the page and you're still on it.

## layout

```
web/src/core   pure planner (no DOM, no network)
web/src/api    fetch client and the OSRM-backed drive-time provider
web/src/ui     vanilla DOM views, theme.css holds the palette
web/test       vitest unit, property and snapshot tests
web/e2e        puppeteer tests
server/        FastAPI gateway, pytest with recorded responses
eval/          ordering benchmark and opt-in suggest eval
examples/      fixture trips you can import
```

PLAN.md has the design decisions, AGENT_LOG.md the build log.
