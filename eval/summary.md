# ordering eval

200 random trips (plus 80 at 9-10 stops), seed 629, 5 to 8 stops, places uniform in the lower-48 box, straight-line drive times (haversine x 1.3 at 55 mph). A quarter are loops. Manual order is the random generation order.

## heuristic (nearest neighbour + 2-opt) vs brute force

- matches optimal: 176 / 200 (88.0%)
- mean above optimal: 0.27%
- worst above optimal: 6.64%
- optimized worse than manual: 0 trips (heuristic also runs 2-opt from the manual order)

Rows for 9 and 10 stops are 40 extra trips each. That is the range where the app actually uses the heuristic, so it gets its own check against brute force there.

| stops | trips | matches | mean gap | worst gap |
|---|---|---|---|---|
| 5 | 51 | 46 | 0.21% | 5.42% |
| 6 | 56 | 53 | 0.19% | 5.52% |
| 7 | 48 | 42 | 0.39% | 6.64% |
| 8 | 45 | 35 | 0.31% | 4.21% |
| 9 | 40 | 34 | 0.18% | 2.34% |
| 10 | 40 | 30 | 0.31% | 3.84% |

## optimized vs manual

- mean drive hours saved: 87.9 h per trip (37.1%)
- total saved over 200 trips: 17583 h

## timing (mean of 50 runs, v24.1.0, darwin/arm64)

| stops | brute force | heuristic |
|---|---|---|
| 8 | 3.82 ms | 0.076 ms |
| 10 | 85.69 ms | 0.192 ms |
| 15 | not run (15! orders) | 0.599 ms |
