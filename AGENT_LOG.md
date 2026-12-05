# agent log

## phase 0: scaffold
- Scaffolded web/ (vite 8, vitest 5, TS 7 strict, biome) and server/ (py 3.12, fastapi, uv, ruff). Root `npm test` runs both: 1 + 1 placeholder tests pass.
- Added biome (lint + format) beyond the listed stack; pre-commit is a plain `.githooks/pre-commit`.
- Dropped python-dotenv; `npm run server` uses uvicorn's `--env-file`.
- No API keys on the machine yet.
