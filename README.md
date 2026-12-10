# milemarker

Plan US road trips around constraints. Give it stops, days at each, and a max drive time per day, and it lays the trip out day by day with a calendar, a map, a budget, and plain-English errors when it doesn't fit. Or give it interests and dates, and an LLM proposes stops that the same planner checks.

All planning (dates, schedule, validation, budget, stop order, import/export) is pure TypeScript in `web/src/core`. The Python server is a thin gateway that holds API keys and talks to Nominatim, OSRM, EIA and Anthropic.

Demo video: [app_demo.mp4 on Google Drive](https://drive.google.com/file/d/1GF7FmGuKdPKiEvp0aJPOrpGRHJ0srNcK/view?usp=sharing)

## setup

Needs Node 24+ and [uv](https://docs.astral.sh/uv/).

```bash
cp .env.example .env
```

Put `ANTHROPIC_API_KEY` (suggest mode) and `EIA_API_KEY` (live gas prices, free at [eia.gov/opendata](https://www.eia.gov/opendata/)) in `.env`. Everything else works without them.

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

1. `npm run server` and `npm run dev`, open http://localhost:5173. Under 860 px wide, a plan / itinerary switch swaps between the editor and the results.
2. **import** (in the ⋯ menu) `examples/worked-example.milemarker.json`. The day list shows 13 days ending Jun 13, with the error pinned on top: one day late, remove 1 stop day or raise max driving to 8 hours. Open **driving**, set max driving per day to 8, and the error clears.
3. **import** `examples/pacific-coast.milemarker.json`. Drive times come from OSRM (a notice appears if the server falls back to straight-line). Check the calendar (colored by stop, drive days hatched), the map (numbered markers, road route) and the budget. **open in google maps** (⋯ menu) opens the whole route in Google Maps, up to 9 stops.
4. Click **shortest** on the stops card. The order and total drive hours change; any date window it breaks shows as a warning.
5. Open **costs** and tick **use today's gas price in each state**. The budget re-prices each leg by its starting state, and the budget tab shows the price per gallon for each leg.
6. **import** `examples/impossible.milemarker.json`: late, over budget and a date-window warning at once.
7. **export**, **new trip**, then **import** the exported file. Same trip back.
8. **suggest a trip** in the header: "national parks and big trees", Seattle to Austin, Jun 1 to Jun 21, 7 h/day. The server first works out how many spare days (and budget) the trip has, then asks for stops that fit. You get one plan with a fits / problems tag, each stop's reason, any rejected stop with why, and **open in editor**. If one try doesn't fit, it tries once more and folds the first try away.
   Then try Seattle to Austin, Jun 1 to Jun 5: it answers right away that there's no room for stops, without calling the model.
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
