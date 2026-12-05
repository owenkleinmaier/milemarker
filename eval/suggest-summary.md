# suggest eval

5 fixed prompts against http://localhost:8000, run 2026-12-05. Drive times from the server matrix (OSRM, straight-line fallback).

- stops proposed (all rounds): 51
- geocode rate: 94.1% (3 not found)
- rejections by reason: not-found 3
- trips that fit: 4 / 5
- average rounds: 2.20

| prompt | rounds | stops | result |
|---|---|---|---|
| national parks and big trees | 3 | 5 | fits |
| blues music, barbecue and old diners | 2 | 6 | fits |
| hot springs and dark-sky stargazing | 2 | 3 | fits |
| fall colors, small towns and covered bridges | 1 | 4 | fits |
| desert hikes and slot canyons | 3 | 3 | late |
