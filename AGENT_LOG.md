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
