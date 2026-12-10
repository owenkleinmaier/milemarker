# agent log

## phase 0: scaffold
- Scaffolded web/ (vite 8, vitest 5, TS 7 strict, biome) and server/ (py 3.12, fastapi, uv, ruff). Root `npm test` runs both: 1 + 1 placeholder tests pass.
- Added biome (lint + format) beyond the listed stack; pre-commit is a plain `.githooks/pre-commit`.
- Dropped python-dotenv; `npm run server` uses uvicorn's `--env-file`.
- No API keys on the machine yet.

## phase 1: model, dates, providers, import/export
- Tests written first; first run failed on missing modules (3 files).
- Dates: strict YYYY-MM-DD parse, UTC ms math. DST cases pass under TZ=America/Indianapolis and UTC (TZ set per test).
- Providers: `DriveTable.leg` is sync, `DriveTimeProvider.table()` async. Fixed matrix is 50 mph and symmetric.
- Import errors name the stop and field ("Stop 3 is missing 'days'"). Unknown fields are dropped.
- Changed one test's form, not its meaning: the round-trip property used an expression-bodied arrow, and vitest 5's matcher return value made fast-check read it as `false`. Switched to a block body.
- 29/29 web tests pass.

## phase 2: scheduler, validator, budget
- Tests first; the 3 new files failed on missing modules.
- Worked example passes day by day: 13 days, ends 2027-06-13, C>End split 4 x 5.5 h. With arriveBy 06-12: one `late` error, "remove 1 stop day or raise max driving to 8 hours a day" (7 h still takes 13 days).
- Decisions: hop limit = min(shortHop, maxDrive); a final short hop rides on the last stop day only if that day stays under max, otherwise it gets its own drive day; zero-stop trips always have at least one day.
- Budget worked example by hand: gas 1975 mi / 30 x 3.50 = 230.42, lodging 12 x 40 = 480, food 13 x 30 = 390, total 1100.42.
- Input errors (days < 1, max <= 0, bad dates, mpg <= 0) are a separate `inputIssues` pass.
- 53/53 web tests pass.

## phase 3: ordering + eval + review 1
- Ordering tests failed first (missing module), then 62/62 pass. Line example: manual X,Y,Z = 8 h, optimized Y,Z,X = 4 h.
- First eval (seed 629, 200 trips, 5-8 stops): heuristic matched brute force 159/200 (79.5%), mean gap 0.72%, worst 17.07%.
- Review 1 (fresh subagent, diff 4d36ca3..b26271f) findings, all fixed with regression tests in test/regressions.test.ts, each shown failing first:
  1. Above 8 stops, optimized could be worse than manual (the heuristic never compared against manual order). Fix: 2-opt from both NN and the given order, keep the shorter.
  2. "Remove N stop days" was assumed, never re-run. It could suggest removing days that don't exist, or that save nothing. Fix: trim from the longest stay and re-run the scheduler. Offered only if it fits; otherwise the message says to drop a stop or move arrive-by.
  3. Infinite leg hours looped until out of memory (confirmed hanging before the fix); a missing matrix pair threw out of planTrip. Fix: `NoRouteError` -> `no-route` error issue.
  4. Duplicate stop ids mixed up warnings and lodging. Fix: `duplicate-stop` input error.
  5-6. Weak evidence: eval now also checks 9 and 10 stops against brute force (the range that actually uses the heuristic); the schedule property now checks ceil(t/max) drive days, even splits, and total hours, with fractional max/hop values.
  7-8. Nits fixed: negative costs, earliest > latest, "Trip is missing 'x'", "File has no trip version".
  9. Not fixed: FixedMatrix treats same-name places as the same spot. It's test-only.
- Changed test validate.test.ts "only the stop-day fix": it asserted "remove 5 stop days" for arriveBy 06-08, the wrong advice from finding 2 (only 3 days are removable and that still ends 06-10). Moved it to arriveBy 06-10, where removing 3 days really fits.
- Eval after fixes: 176/200 (88.0%) optimal, mean gap 0.27%, worst 6.64%; at 9-10 stops 64/80 optimal, worst 3.84%; 0 trips worse than manual. Timing: brute 8 = 3.9 ms, 10 = 84 ms; heuristic 15 = 0.56 ms.
- 71/71 web tests pass.

## phase 4: UI
- Vanilla DOM, strict TS: editor (all trip fields, stops with up/down/remove, manual/optimized toggle, live gas checkbox), day list (issues pinned on top and repeated on their day), calendar (colored by stop, drive days hatched peach), budget, Leaflet map. The draft is saved to localStorage.
- The editor re-renders only on structural changes (add/remove/move a stop, loop, mode). Typing just re-plans, so inputs keep focus.
- e2e (puppeteer, vite started in-process, /api mocked by request interception, outside hosts answered 204): build trip -> day list, and export -> new -> import gives identical day list. 2/2 pass on straight-line times.
- Not test-first: the UI and the e2e tests were written in the same step, and the e2e tests passed on their first run. They were never seen failing.
- Checked screenshots headless (`npm --prefix web run shots`). Fixed from what they showed: per-row fade animation made rows look faded on every keystroke, drive rows repeated "X -> Y", multi-day drives now show "2 of 4", results pane is sticky.
- Biome: turned off `noDescendingSpecificity` for CSS (cascade order is intentional).

## phase 5: geocoding + suggest
- Model: `claude-haiku-5-5` (cheapest current), overridable with `LLM_MODEL`. Tool use is `tool_choice: auto` + `strict: true` + a prompt naming the tool, so it still works if `LLM_MODEL` points at a model that rejects forced tool choice (Opus 5.5, Sonnet 5.5).
- Nominatim: recorded real responses for 10 US queries + 3 unrestricted (tests/fixtures/nominatim, `scripts/record_nominatim.py`). Rate limit is an async lock + monotonic clock; tested with a fake clock (sleeps of 1.0 s between calls). Responses cached 24 h.
- Found while recording: an unrestricted search for "Banff National Park, MT" returns nothing, while "Banff National Park" alone returns Canada. The outside-US check searches the bare name. Unrestricted results carry a country code, not a state ("CA" = Canada), so that path returns only `country_of()`.
- Reachable rule as in PLAN.md: road(start, stop) + road(stop, end) <= tripDays x maxDrive x 55, road = haversine x 1.3.
- Server tests written first (collection failed on missing modules), then 23/23 pass: 5 parks accepted, Crystal Dragon not-found, Banff outside-us (by state, and by geocode with a wrong US state), Acadia on a 4-day Seattle loop too-far (limit 1,760 mi), duplicate kept once, days 0 rejected, malformed -> one retry -> clear error, no key -> 503 with a message.
- TS suggest loop tests first (missing module), then 5/5: fits in 1 round; errors and previous stops sent back; a fake LLM that never fixes it stops at 3 and returns the closest plan (fewest errors, then fewest days over).
- e2e 3/3 (suggest flow mocked). Web unit 76/76. Live LLM not run: no ANTHROPIC_API_KEY.

## phase 6: gas, OSRM, map
- EIA series checked against the live duoarea facet list (DEMO_KEY): state series exist only for CA, CO, FL, MA, MN, NY, OH, TX, WA. Others use sub-region (1A/1B/1C, 5-except-CA), then PADD, then NUS. Recorded fixture (week of 2026-11-30): 9 states on their own series, 42 on regions, no key stored.
- Gas and OSRM tests first (collection failed), then 36/36 server tests pass. Fixture match strings had to use the router's own coordinate formatting (5 decimals); the record script now imports it.
- Frontend `ApiProvider` (tests first, 4): dedupes places, OSRM null -> Infinity -> `no-route` error, server failure -> straight-line table with a visible notice. Live gas fetched once when "live" is on; failure -> $3.50 with a notice. The map draws the OSRM route geometry, or straight lines with a flash message.
- Live smoke test, once, against the real upstreams (EIA via DEMO_KEY): geocode "Crater Lake" -> OR first; matrix Seattle/Crater Lake/Austin -> Seattle-Austin 38.8 h, 2,112 mi; route 51 points; gas 51 states (WA 4.466 SWA, KS 3.187 R20); suggest -> 503 "needs ANTHROPIC_API_KEY" (no key).
- 80/80 web, 36/36 server, 3/3 e2e (e2e leaves /api/matrix unmocked, so it runs on the straight-line fallback).

## review 2 (fresh subagent, diff since phase 3)
- Fixed, each with a regression test seen failing first (5 server, 4 web; one more web test guards the problem-size limits and passed from the start):
  - A stop added before the new OSRM matrix arrived was planned against the old table and showed a false "No drive route found". Places missing from a matrix now get a straight-line estimate until the next table lands.
  - Suggest counted a round with zero usable stops (all rejected) as a fit. It is now a `no-stops` error, and server rejections are sent back to the model with the planner's problems, capped at 20 items x 500 chars.
  - The straight-line fallback notice was dropped in suggest rounds. Rounds now show every issue. Plan-mode tabs other than days pin errors and notices, not just errors.
  - `previous` on /api/suggest had no size limit (prompt stuffing past the 500-char interests cap). It is now max 8 stops and 20 problems of 500 chars.
  - Hawaii stops passed the straight-line reachable check. They are rejected as too-far ("you can't drive there").
  - Public OSRM answers NoSegment with HTTP 400, which showed as "unavailable". 4xx bodies are now read, so the user gets "couldn't connect these places".
  - One non-numeric EIA value failed the whole gas endpoint. The row is skipped.
  - Reversed suggest dates gave "covers at most -440". The request is now rejected.
- Fixed without a test: the map's route callback redrew the plan it captured instead of the current one. Removed a stray iCloud duplicate, `web/src/ui/main 2.ts`.
- Not fixed, logged: suggest can take about 16 s a round, because rejected stops cost up to 2 Nominatim calls behind the 1 req/s limiter, which typeahead shares. A state's own EIA series beats a fresher regional price even when it is weeks old. The rate limiter has no concurrency test; the reviewer read the logic and found it correct.

## phase 7: hardening
- `examples/` has 4 importable trips (worked example, Pacific coast, Texas loop, impossible), with snapshot tests of day list, issues, order and budget.
- `eval/suggest.ts` (`npm run eval:suggest`) is opt-in. It checks /api/health first and was not run: no ANTHROPIC_API_KEY.
- One biome config at the root now lints web/ and eval/. Before, eval/ was never linted.
- README has setup, run, test and a demo checklist. The checklist numbers were checked against the snapshots.
- Final: web 89/89, server 41/41, e2e 3/3, lint clean. Eval unchanged: 88.0% optimal at 5-8 stops, 0 trips worse than manual.

## live suggest eval
- `npm run eval:suggest` with `claude-haiku-5-5`, run once on 2026-12-05 after the key was added. 11 suggest calls and 11 matrix calls, all 200 (real OSRM, no straight-line fallback). No key in the server log or the summary.
- 51 stops proposed, 94.1% geocoded (3 not found, no other rejections). 4 of 5 trips fit, averaging 2.2 rounds. "Desert hikes and slot canyons" (Denver to Austin, 7 days, 8 h/day) was still late after 3 rounds, so the loop returned the closest plan, as designed. Results in `eval/suggest-summary.md`.

## map fix (from your screenshot)
- CARTO's dark basemap now answers every tile with "API KEY REQUIRED". The e2e tests answer outside hosts with 204, so they never saw it. Switched to the standard OpenStreetMap tiles (no key, attribution kept), darkened with a CSS filter on the tile pane only, so markers and the route keep their colors.
- Pin labels were off-center for two reasons. Leaflet's CSS loads after ours and reset `display` to block, so the selector is now `.leaflet-marker-icon.pin`. And stop markers had the class `stop`, which picked up the editor card's 10px padding, so they are now `via`.
- Checked in the browser pane on the Pacific coast example: tiles load, and all 7 labels measure dead center (offset 0.0 px). No automated test: it is CSS plus a tile URL, and the e2e harness blocks outside hosts.

## exact route on the map
- The route line was rough because the server asked OSRM for `overview=simplified` (70 points for the Pacific trip). It now asks for `overview=full`: 55,079 points, rounded to 5 decimals (about 1 m). The response is about 1.2 MB and took 2.3 s the first time; it is cached for 24 h after that, and Leaflet thins the line at each zoom. Test first: it checks the request asks for full geometry and that coordinates are rounded. The recorded fixture stays simplified to keep the repo small; the response shape is the same.
- Considered Google Directions. Not used: it needs a billed key, and Google's terms don't allow showing its routes on a non-Google map. OSRM full geometry follows the same OSM roads the tiles draw.
- Checked in the browser pane: zoomed near Redwood, the line follows US-199 and CA-299.

## saved trips, suggest modal, suggest a stop (your request)
- Choices you made: suggest opens in a modal over the plan, adding a stop means picking from 1 to 3 suggestions, and trips autosave to a list.
- Saved trips: `milemarker.trips` in localStorage, keyed by trip id, plus `milemarker.current`. An untouched new trip isn't saved. The old single-draft key is moved into the list on first load (yours carried over). The trips modal lists name, stop count and start date, with open and delete (delete asks first). 7 unit tests written first, seen failing.
- Suggest a trip: the plan/suggest toggle is gone. "suggest a trip" in the header opens the same suggest form in a modal; "open in editor" closes it and loads the trip in the plan.
- Suggest a stop: a button in the stops card. Server: `existing` stops on /api/suggest (max 20) switch to 1-3 stops, the prompt lists the current stops, and names or spots within 1 mile of an existing stop are rejected as duplicates. 5 server tests written first, seen failing. Core `addStop.ts`: manual order inserts where it adds the least driving, optimized appends; each candidate gets its own plan; without arrive-by the request allows a week past the current end. 6 tests written first. One test's arrive-by date was my guess and wrong before it ever passed; I set it from the real end dates (Jun 10 and Jun 14 -> Jun 11). The modal shows each candidate's reason and "+N days, still fits, ends X" or its first error; after an add, the remaining candidates are re-planned against the new trip.
- e2e: the suggest test now opens the modal (UI changed on request). Added saved trips (new -> trips -> open, then reload) and suggest a stop. These were written after the UI, not seen failing.
- Checked in the browser pane against the real server: your old draft showed in trips, and suggest a stop with Haiku for "a hot spring in the desert southwest" returned Bishop, CA (still fits) and Ojo Caliente, NM (+1 day, still fits). Nothing was added to the trip.
- web 102/102, server 47/47, e2e 5/5, lint clean.

## icons, welcome screen, AI sparkle (your request)
- Added dependency: `lucide` 1.88.0 (ISC), approved by you. `ui/icons.ts` wraps the 14 icons used: 1.75 stroke, 15 px, aria-hidden.
- Icons on the header buttons, the four tabs, stop up/down/remove (each with an aria-label), trips delete, and modal close.
- The sparkle (mustard) marks everything AI: "suggest a trip", "suggest a stop", both "suggest stops" buttons, the two AI dialog titles, and stops that came from a suggestion. Stops now carry `suggested: true`, kept through export and import (bad values rejected). 3 tests written first, seen failing.
- Welcome screen replaces "Pick a start and an end to see a plan.": "where to?", a short how-to, "or let AI suggest a trip", and "open a saved trip" when there is one. Tabs stay hidden until there's a plan.
- Checked in the browser pane: header, tabs, welcome, trips dialog, stop tools, suggest-a-stop dialog. The e2e test for adding a stop now also checks the AI mark is on the added stop only.
- web 105/105, e2e 5/5, lint clean.

## hint text and notices removed (your request)
- Removed: success flashes (imported, added, suggested trip opened), the optimized-order note, the suggest-form explanation, the add-stop "each result shows..." line, the welcome paragraph, the live-gas "week of" notice, and all input placeholders.
- Kept on purpose: error messages, and the notices that say drive times are straight-line estimates or gas fell back to $3.50, because the spec requires the fallback to be visible.
- Fixed: the tabs showed on the welcome screen because `.tabs` overrode `hidden`. Checked in the browser pane.
- web 105/105, e2e 5/5, lint clean.

## days and map combined, click to zoom (your request)
- The map tab is gone. The days tab shows the day list with a sticky map beside it, or above it under 1200 px. Clicking a drive day zooms to that leg and highlights it (lime, the other legs dimmed). A stop day zooms to the stop. Clicking the same day again zooms back out. Changing the trip's places clears the selection.
- To zoom to one leg, the route is split per leg. The server now returns `legMiles` from OSRM's legs, and `core/route.ts` cuts the line by each leg's share of the distance, so loops and out-and-backs split at the right place (nearest-point matching would cut a loop back at its start). Without road geometry, each leg is a straight segment. Tests first, seen failing: 1 server and 6 web (split by share, out-and-back loop, day -> leg or stop).
- Renamed map helpers that Biome mistook for focused tests (`focus` -> `zoomTo`, `fit` -> `frame`).
- Checked in the browser pane on the Pacific coast trip at 1440 and 900 px wide: day 9 highlights exactly pin 3 to pin 4, day 10 centers Redwood, and clicking again zooms out.
- e2e: one run failed once in the add-stop test right after the change. It didn't reproduce in the next 9 full runs, and I didn't capture the error. Logged as an unexplained flake, not fixed.
- web 111/111, server 48/48, e2e 5/5, lint clean.

## reverted: days and map back to separate tabs (your call)
- Reverted the three commits for the combined view: the UI, the route split in `core/route.ts` with its 6 tests, and `legMiles` on the server with its test. The split only existed for click-to-zoom, so keeping it would have been dead code.
- Checked in the browser pane: days, calendar, map and budget tabs are back, and the map shows the full road route.
- web 105/105, server 47/47, e2e 5/5, lint clean.

## logo (your pick: the mile post)
- Header: a sage sign with "mm" on a post, then "mile" in cream and "marker" in sage, as an inline SVG drawn with the theme variables (`ui/logo.ts`).
- Favicon `web/public/favicon.svg`: the same sign and post, with two bars in place of "mm" because text in a 16 px icon can't load the font.
- Checked in the browser pane: the header renders, and /favicon.svg serves as image/svg+xml. web 105/105, e2e 5/5, lint clean.

## design review pass (your picks: first pass, place search, phone switch; plain labels, no hint text)
- Phone width: measured 390 px wide with nothing past the edge on every tab and on the plan view (the review saw 627 px). New, import and export moved into a ⋯ menu. Under 560 px "trips" shows as an icon and "suggest a trip" reads "suggest". The view tabs scroll in their own row.
- Under 860 px a plan / itinerary switch shows one pane at a time. Opening a saved, imported or suggested trip goes to the itinerary.
- Labels are 12 px in the brighter secondary grey, and inputs are taller. The trip card now runs start, end, dates, name. Driving and costs are folded sections that remember whether they're open across re-renders.
- Labels renamed instead of adding hint text: "max driving per day (h)", "max drive on a stop day (h)" (was "short hop h"), "my order" / "shortest" with tooltips (was manual / optimized), "use today's gas price in each state" (was live gas prices).
- Summary is now `core/summary.ts`: "1 day · arrives Dec 6 · est. $72". The status pill shows errors, then warnings, then "under budget" / "on time" only when a budget or arrive-by date is set. 7 tests, seen failing first (missing module). A "calculating route" spinner shows while drive times load.
- Welcome screen: "plan your next road trip" with one line on what to do, and "suggest a trip" as a secondary button. This brings back a welcome paragraph, which the hint-text pass had removed.
- Place search: the results float in a bounded dropdown, with a spinner while searching, arrow keys, Enter and Escape. The duplicate "Bloomington, CA" was two Nominatim results 0.4 miles apart. The server now drops results with the same name and state within about 15 miles. 2 server tests, the first seen failing. Same-name towns far apart in one state are still both listed with identical labels; I didn't add a county.
- e2e: the harness now uses a 1280x900 viewport, because the 800 px default now gets the phone layout. Tests open the ⋯ menu and the driving section where needed. A new phone-width test was written after the fix, so it never failed.
- Checked in the browser pane at 1024 px and 390 px: Bloomington -> Chicago, keyboard pick, the budget pill, the menu.
- web 112/112, server 49/49, e2e 6/6, lint clean.

## scrolling (your request)
- Desktop (over 860 px): the header stays put and the editor and the results each scroll on their own. Scrolling the editor no longer moves the header or the itinerary. Thin scrollbars and `overscroll-behavior: contain` stop a pane from scrolling the page at its end. Phone width keeps normal page scrolling, with the header now sticky.
- Checked in the browser pane at 1280x800: with the editor scrolled 335 px, the page scrolled 0 and the header and results stayed in place. At 390 px the page scrolls, the header stays on top, and the page is still 390 px wide.
- e2e: the first run timed out in `page.goto` during harness setup, before any test step ran, while the machine's load average was about 11. The next two full runs passed (52 s, then 17.7 s). Logged, not changed.
- web 112/112, e2e 6/6, lint clean.

## results fill the screen (your request)
- Removed the fixed caps: the calendar grid (640 px) and budget tables (560 px) now use the full width, and calendar cells grow with window height (56 to 120 px). On desktop the map fills the space left under the tabs, at least 420 px, instead of a fixed 560 px. Phone width keeps the 560 px map.
- `.results` is a flex column on desktop, and its children don't shrink, so the scrollable tab row can't get squashed.
- Checked in the browser pane at 1600x900: calendar, budget and map are all 1128 px wide, the map ends 20 px above the window bottom with tiles filling it, and calendar cells are 99 px tall.
- e2e 6/6, lint clean.

## suggest: faster and better (your request)
- Cause: a new trip always asked for 3 to 8 stops, whatever the dates. Indianapolis to Austin in 4 days at 6 h/day has no spare day, so every round failed: 3 one-day stops (5 days late), then 0-day stops that got rejected, then the first answer again. Each round was a model call plus place lookups at one per second.
- The browser now sends a baseline with each suggest request: the trip's days and cost without new stops, and lodging plus food for one more day. The server works out the room (spare days, capped by budget). With no room it answers at once with the reason and never calls the model (422). Otherwise it asks for 1 to min(8, room) stops (3 when adding) and tells the model the room.
- Stops with 0 days become 1 day instead of being rejected. If the days add up to more than the room, the longest stops lose days until they fit. The `bad-days` reject code is gone.
- Rounds dropped from 3 to 2. The dialog shows one card with the best plan and a fits/problems pill; earlier tries are folded away.
- The add-a-stop dialog sends the current plan as its baseline and updates it after each add.
- Tests first: 8 new or changed server tests and 3 web tests, failing before the change. Server 55/55, web 113/113, e2e 6/6, lint clean.
- Checked in the browser pane against the real model. Indianapolis to Austin, Jun 1-4, $750: the no-room message came back in 0.6 s. Jun 1-10, $2000: 4 stops that fit on the first try in 16 s.

## open in google maps (your request)
- New ⋯ menu item, **open in google maps**: one Google Maps directions link (`maps/dir/?api=1`) with the start, the stops in planned order (so **shortest** is followed) and the end, by coordinates, driving. Built in `core/googleMaps.ts`, with no new dependency and no server change.
- Google's URL docs: at most 9 waypoints (3 in mobile browsers) and 2,048 characters. Over 9 stops, the menu shows a message instead of a cut-down route. The 3-stop mobile browser limit isn't handled.
- Apple Maps and Waze were left out: their links take one destination, not a whole trip.
- Tests first: 4 unit tests and 1 e2e test (with `window.open` stubbed), both seen failing. Menu labels no longer wrap.
- Opened a generated link in the browser pane: Google routed Seattle, Crater Lake, Yosemite, Austin (46 h). Google labels coordinates with the nearest business, such as "Jelbax, 909 5th Ave" for Seattle.
- web 117/117, server 55/55, e2e 7/7, lint clean.
- Switched from coordinates to "name, state" (your call), since Google labeled coordinates with the nearest business, such as "Jelbax, 909 5th Ave" for Seattle. Tests changed first and seen failing. In the browser pane Google now shows Seattle, Washington, Crater Lake National Park, Yosemite National Park, Austin, Texas (43 h). A small or ambiguous place name could match the wrong place in Google.
- web 117/117, server 55/55, e2e 7/7, lint clean.

## font: DM Sans (your request)
- Compared the app in JetBrains Mono, IBM Plex Mono, Recursive, Instrument Sans, Bricolage Grotesque, DM Sans and Space Grotesk, by injecting CSS into headless screenshots without code changes. You picked DM Sans.
- `theme.css` loads DM Sans (Google Fonts, the same way JetBrains Mono was loaded) and `--font` uses it. Numbers use `tabular-nums` everywhere so hours, miles and money still line up.
- The type scale moved up about 1 px because a sans reads smaller than mono at the same size: body 13 to 14 px, small text and labels 11 to 12, headings 12 to 13, the summary line 14 to 15, the logo 18 to 19, the welcome heading 16 to 20, and calendar cell labels 10 to 11.
- The "mm" in the logo mark touched the sign's edges in DM Sans, so it is now 11 px and semibold.
- Checked in headless screenshots at 1280x800 (welcome, days, calendar, budget, suggest dialog, the impossible example's errors) and at 390x844.
- web 117/117, server 55/55, e2e 7/7, lint clean. No test depended on the font.

## font: Instrument Sans (your request)
- Switched `--font` from DM Sans to Instrument Sans (the font on your site). The type scale from the DM Sans change stays.
- Instrument Sans has a narrow space and the middle dot sits off-center, so "10 days · arrives" read as "10 days·arrives". Body text gets `word-spacing: 0.12em`. The title slide also has en spaces around its two dots.
- Checked in headless screenshots at 1280x800 (days, calendar, budget, suggest dialog, the impossible example's errors) and at 390x844.
- web 117/117, server 55/55, e2e 7/7, lint clean.

## readme: demo video (your request)
- Added the Google Drive demo video link under the intro. Made the EIA mention a link.
- Checked the scripts, example files, `.env.example` and the files it names against the repo. They match.
