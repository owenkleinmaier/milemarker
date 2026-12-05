# milemarker

Plan US road trips around constraints. Give it stops, days and a max drive time per day and it lays out the trip day by day, with a calendar, a map, a budget and plain-English errors when it doesn't fit. Or give it interests and dates and an LLM proposes stops that the same planner checks.

## setup

Needs Node 24+ and [uv](https://docs.astral.sh/uv/).

```
cp .env.example .env        # add ANTHROPIC_API_KEY and EIA_API_KEY
npm --prefix web install
cd server && uv sync && cd ..
```

## run

```
npm run server   # api on :8000
npm run dev      # web on :5173, proxies /api
```

## test

```
npm test         # vitest + pytest
npm run e2e      # puppeteer, server mocked
npm run eval     # ordering benchmark -> eval/summary.md
```
