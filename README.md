# Service health: the morning page

Run it: `npm start` then open http://localhost:3000 (Node 18+, no dependencies, no install step).
Test it: `npm test`

## What it shows
A page for an ops lead with ten minutes. Top to bottom:
1. **A red box naming any service getting worse**, with a plain-English reason. Click a name to filter to it.
2. **Three numbers:** services needing attention, error rate (last 7 days vs the 7 before), spend with cost per 1k requests.
3. **A per-service table** with trend arrows and an error-rate sparkline. Flagged rows are tinted.
4. **Filters:** service and date range (stretch). Trend comparison needs a range of 14+ days; below that the page says so instead of guessing.

API: `GET /api/summary?service=&from=&to=` and `GET /api/quality` (list of data adjustments, also shown under "Data notes" on the page).

## Rough edges in the data, and what I did
| Found | Handling |
|---|---|
| `payments-api` 2026-10-12 appears twice, identical | Kept one. |
| A `Payments-API` row (2026-10-19) with 588k requests, 46 ms p95. Payments normally does ~90k and ~180 ms. `web-gateway` has no row that day and these numbers match its scale | Lower-cased names, which exposed it as a second, conflicting payments row for that day. Excluded it and kept the normal one. I did **not** reassign it to web-gateway: probably right, but a guess. It's listed in Data notes. |
| `p95_ms` null (media-resize 10-05, auth-api 10-15) | Row kept for requests/errors/cost; excluded from latency stats only. Never treated as 0. |
| `search` cost of -130.28 on 10-09 | Treated as missing for cost only. |
| `web-gateway` has no row on 10-19 | Reported as a gap, not filled in. |

Metric choices: error rate is `sum(errors)/sum(requests)`, not an average of daily rates, so busy days count more. Latency uses the **median** of daily p95s, since an average of percentiles isn't meaningful and the median resists a single bad day.

## What it found
`search` is getting worse: error rate ~0.6% to ~2.7% and p95 ~260 ms to ~1.1 s, comparing the last 7 days with the 7 before. Nothing else crosses a threshold. The numbers come from the data, not hard-coded.

## Flag rules (tune these)
Last 7 days vs previous 7 in the selected range. Errors: at least 1.5x **and** at least +0.3 percentage points (so tiny rates don't cry wolf). Latency: median p95 at least 1.25x. These are my judgement; I haven't tested them against history.

## Tests
`test/data.test.js` covers dedupe, the conflicting-row case, null/negative handling, weighted error rate, flagging a worsening service (and not a steady one), and the under-14-days case.

## What I'd change
The flag thresholds are fixed numbers I picked. With more time I'd set them per service from its own normal variation (e.g. flag when it's beyond 3 standard deviations of its own history). `reports` has a steady ~1 s p95 that a fixed rule can't tell apart from a real regression elsewhere. I'd also check the page on a narrow phone screen, which I only designed for, not tested.

## Not done
Free-text search. I judged a service filter enough for eight services.
