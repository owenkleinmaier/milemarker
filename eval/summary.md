# ordering eval

200 random trips, seed 629, 5 to 8 stops, places uniform in the lower-48 box, straight-line drive times (haversine x 1.3 at 55 mph). A quarter are loops. Manual order is the random generation order.

## heuristic (nearest neighbour + 2-opt) vs brute force

- matches optimal: 159 / 200 (79.5%)
- mean above optimal: 0.72%
- worst above optimal: 17.07%

| stops | trips | matches | mean gap | worst gap |
|---|---|---|---|---|
| 5 | 51 | 42 | 0.49% | 8.42% |
| 6 | 56 | 48 | 0.64% | 10.05% |
| 7 | 48 | 38 | 1.09% | 17.07% |
| 8 | 45 | 31 | 0.70% | 7.89% |

## optimized vs manual

- mean drive hours saved: 87.9 h per trip (37.1%)
- total saved over 200 trips: 17583 h

## timing (mean of 50 runs, v24.1.0, darwin/arm64)

| stops | brute force | heuristic |
|---|---|---|
| 8 | 3.23 ms | 0.047 ms |
| 15 | not run (15! orders) | 0.264 ms |
