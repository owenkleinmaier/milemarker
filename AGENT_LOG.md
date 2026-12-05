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
