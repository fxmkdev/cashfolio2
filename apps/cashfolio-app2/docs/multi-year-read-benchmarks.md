# Multi-year read benchmarks

The [HTTP fixture runs](multi-year-read-http.csv) cleared the 24 cold failures
recorded for the fixed presets under both provider plans. Each request has a
[read budget](resource-limits.md) of 60 seconds and 250 provider attempts.

## Lifetime checks on December 31, 2026

The lifetime checks extend the
[HTTP fixture](../src/server/period/test-support/read-benchmark/multi-year-reads.integration.ts)
with a separate book per profile opened July 15, 1922. All Time ends December
30, 2026 (105 annual points). All Complete Years covers 1923–2025 (103 years,
1,236 months). Both use six History pages for totals and six for the selected
grocery account. Other readers use one logical window, preserving the original
FIFO, transfer clearing and opening positions. The four original controls use
their unchanged 2015 books. The [request rows](multi-year-read-lifetime.csv) use
the same measurement rules as the fixed presets. For History a new step with
`pending=false` completes a page. Totals appear only after the final page.

The two serial runs used Node 26.15.1, PostgreSQL 17.12 and Redis 8.12.2 with
its bundled TimeSeries module on macOS arm64. The Redis app ACL, private socket,
disposable PostgreSQL database and deterministic HTTP responses follow the
procedure below. No provider traffic leaves the fixture. The results are single
observations. Local developer checks overlapped parts of the runs, so the
timings are budget checks and cannot establish small performance differences.
Peak RSS includes earlier allocations in the same process.

| Plan       | Window             | Cold successes | Requests | Peak attempts/request | Slowest request (ms) | Slowest complete read (ms) | Peak RSS (KiB) |
| ---------- | ------------------ | -------------: | -------: | --------------------: | -------------------: | -------------------------: | -------------: |
| range      | Fixed controls     |          84/84 |      194 |                    97 |              1268.44 |                    1285.72 |        1004992 |
| range      | All Time           |          21/21 |      144 |                   153 |              1481.74 |                    3833.52 |        1120544 |
| range      | All Complete Years |          21/21 |      144 |                   152 |              1393.60 |                    3745.94 |        1136928 |
| restricted | Fixed controls     |          84/84 |      230 |                   250 |              2862.01 |                    7952.31 |        1036368 |
| restricted | All Time           |          21/21 |      176 |                   250 |              2091.28 |                    7155.31 |        1040960 |
| restricted | All Complete Years |          21/21 |      168 |                   250 |              1223.01 |                    3623.58 |         912512 |

Each plan completed 294 logical reads. All 1,056 requests returned 200 within
the 60-second and 250-attempt budgets. Repeats, warm metrics and later fund
pages required zero attempts. The range run used eight quote continuations, the
restricted run 100. Neither ACL log showed a denial, and Redis reported no
failed or rejected TimeSeries commands.

The busy All Time overview used 73 attempts in range mode and 785 across four
restricted requests (250, 250, 250, 35). Only the last response carried report
data. Its 15,497,226-byte base bypassed Redis on both cold and repeat reads. The
two largest restricted All Time History reads each used 1,407 attempts across
nine requests for each large profile. Oversized All Time Transactions returned
14,588,626 bytes. The largest per-request SQL count was 730.

The longer fixtures preserve the busy household's daily activity from 2015
through July 2026. Earlier years include opening positions and sparse grocery
bookings. They exercise long price histories without simulating a century of
daily trading. Each long fixture adds a pending transfer across each distinct
lifetime cutoff and a separate expense today. The two cutoffs coincide on
January 1. The fixture records one UTC day at seeding, and tests January 1 and
2, 2027 against the stored postings. Each window must include the debit and
return its matching credit dated one day after the cutoff. The independent
posting checks also exclude today's standalone expense. The gain/loss check
selects the active Apple account by identity and checks all its execution IDs
and closing quantity. Transactions still checks every posting, including the
archived account with the same name.

### Isolated server memory

The matrix reached 1,136,928 KiB (1,110.3 MiB) in the Vitest process. That
process retains fixtures, independent expectations and prior reads. To measure
the app separately, the
[browser probe](#reproduce-the-isolated-server-measurement) ran a fresh Node
26.15.1 E2E server on macOS arm64 with `--max-old-space-size=512` (608 MiB total
V8 heap limit) and compared server RSS against 1,024 MiB. The child recorded
`process.resourceUsage().maxRSS` at HTTP response completion. This OS high-water
mark includes native memory and serialization in the server. It excludes
Chromium, Vitest, PostgreSQL and Redis, which ran in separate processes.

The oversized book had 47 accounts, 8,422 transactions and 17,146 postings. The
first navigation started cold. The second used the same server and quote cache.
Both completed without HTTP errors.

| Browser navigation             | Peak server RSS through navigation (KiB) | Elapsed (ms) | Slowest server function (ms) | Synthetic attempts | Most attempts in one request | Largest HTTP response body (bytes) |
| ------------------------------ | ---------------------------------------: | -----------: | ---------------------------: | -----------------: | ---------------------------: | ---------------------------------: |
| All Time and six History pages |                                   528368 |     11310.92 |                      1803.21 |               1409 |                          250 |                             236353 |
| Pinned Transactions            |                                   616304 |      1435.54 |                       568.54 |                  2 |                            2 |                           20571166 |

The server consumed three single-use checkpoints (5,829, 11,628 and 17,527
bytes) before finishing the overview. The last had 895,012 ms left. All were
within the 2 MiB, 128-step and 15-minute limits. The attempt count reached the
250-attempt budget per request and resumed without returning a partial overview.
The chart loaded all 105 points. TimeSeries showed no failed or rejected
commands and the ACL log was empty.

Peak server RSS was 601.9 MiB, 422.1 MiB below the comparison threshold. An
earlier diagnostic reached 627,152 KiB (612.5 MiB) and required terminating the
child after HTTP shutdown. The final probe bounds child cleanup. These are
single-browser observations with deterministic quotes and sparse early years.
The local old-space cap does not enforce a Linux container limit. Concurrent
readers, production authentication, external provider latency and a century of
daily trades remain unmeasured. The observed difference cannot be treated as
guaranteed capacity.

### Issues found during measurement

- A 100-year page of the busy scope exhausted the 2 MiB quote checkpoint on the
  fifth step. The report now requests at most 20 years per page, below the
  unchanged 100-year endpoint limit. The browser validates all pages before it
  displays the chart. Parallel valuation tasks finish before a continuation
  closes its request.
- A pre-1970 lookup sent a negative timestamp to RedisTimeSeries. Those dates
  now bypass TimeSeries and use the existing archive. The fixture rejects any
  failed or rejected TimeSeries command.
- The original gain/loss expectation pooled two Apple accounts, and the cold
  assertion counted hits from earlier continuation steps as pre-existing
  entries. Both fixture checks now reflect the specific account and request. The
  first run failed these checks or the checkpoint guard on both large lifetime
  profiles. The [diagnostic rows](multi-year-read-lifetime-diagnostics.csv)
  capture the requests before each failure. The fifth scoped request threw
  before producing a row. The two fixture assertions failed after the final
  request returned. Only completed reruns appear in the results table.

## HTTP results on December 30, 2026

The app-role run at `fb57a565d` used Node 26.15.1, PostgreSQL 17.12, Redis
8.12.2 and TimeSeries 8.12.0 on macOS arm64. Each mode completed 194 reads with
all completeness assertions, including 84 cold starts and 84 repeats. No request
returned 429 or 503. Repeats and later fund pages required zero provider
attempts. The
[request budgets](resource-limits.md#request-local-calculation-budgets) remained
250 attempts and 60 seconds.

| Plan       | Cold successes | Requests | Peak attempts per request | Slowest request (ms) | Slowest complete read (ms) | Peak RSS (KiB) |
| ---------- | -------------: | -------: | ------------------------: | -------------------: | -------------------------: | -------------: |
| range      |          84/84 |      194 |                        97 |              1603.33 |                    1640.12 |         842864 |
| restricted |          84/84 |      230 |                       250 |              1278.14 |                    3738.66 |         920496 |

On the busy ten-year overview, 48 ranges and 13 additional stock pages completed
in one request. Restricted plans needed 659 attempts across three requests (250,
250, 159), including three unsupported range probes. Only the last response
contained a report. The most expensive restricted reads were ten-year annual and
scoped History, each with 713 attempts. Restricted plans used 36 automatic
continuations across the 24 formerly failing cold cases. See
[fixed multi-year reads](valuation-caching.md#fixed-multi-year-reads) for the
cost of repeating the reader and the shared Redis requirement.

These are single observations. The two modes ran sequentially. Neither
overlapped a unit test or lint run. Compare attempts and completeness across
plans. The timings exclude live provider latency. Compared with the
[unrestricted run](https://github.com/fxmkdev/cashfolio2/blob/38705aa830475249c6cecc9751df02651bfd6568/apps/cashfolio-app2/docs/multi-year-read-http.csv),
[second review run](https://github.com/fxmkdev/cashfolio2/blob/04cca54d22ded3a5912b752b8977b83a46bc25cd/apps/cashfolio-app2/docs/multi-year-read-http.csv),
[first review run](https://github.com/fxmkdev/cashfolio2/blob/759fea98bbdfbc5095c0a8c8e05d44c58471dac8/apps/cashfolio-app2/docs/multi-year-read-http.csv)
and the
[pre-review run](https://github.com/fxmkdev/cashfolio2/blob/30c6dfc631cc5aa578a20b77b7facf2a16456c58/apps/cashfolio-app2/docs/multi-year-read-http.csv),
all 424 request rows retain the same cases, statuses, continuation boundaries
and provider counts. Restricted peak process RSS was 920,496 KiB with the app
role, compared with 913,168 KiB in the last unrestricted run. These process-wide
samples include earlier test allocations and do not isolate memory used by an
individual reader.

During development, the sparse ten-year repeat detected a second fetch of 2015
prices after Redis retention evicted them. One expiring archive per series now
keeps those dates and earlier predecessors available. A separate oversized
annual assertion looked only at step one's 1,359,736 bytes. The 7,117,067-byte
entry was encoded on step two. The oversized check now takes the maximum across
the whole read.

### Redis deployment check

Both modes used the versions in the
[Redis image](../../../infra/cashfolio-redis/Dockerfile) and its
[module manifest](https://github.com/redis/redis/blob/8.12.2/modules/modules.yaml).
The [benchmark](../src/server/period/test-support/read-benchmark/environment.ts)
reads the app rules from the
[entrypoint](../../../infra/cashfolio-redis/entrypoint.sh) and starts Redis with
a private ACL file. The default user is off. The app client authenticates as
`cashfolio-app` with `~* +@read +@write -@dangerous`. A separate administrator
checks that `MULTI` and `EXEC` are denied, resets fixtures and verifies the ACL
log stays empty. The app disables the optional `CLIENT SETINFO` handshake
because the role excludes it.

The
[permission tests](../src/server/period/test-support/read-benchmark/multi-year-reads.integration.ts)
exercise concurrent archive writes, an interrupted series expiry, expiring hash
fields, a predecessor 13 years earlier, clearing and single-use checkpoints. The
previous transaction-based archive required commands denied to the app. These
runs use production cache functions throughout. Both ACL logs were empty. Redis
recorded 969 range and 963 restricted `HSETEX` calls, including five control
writes in each run. `GETDEL` ran twice in the range run and 38 times in the
restricted run. Two calls in each run check one-use behavior and the remaining
36 consumed real continuations. Redis reported zero rejected or failed calls for
the measured hash, TimeSeries and checkpoint commands.

### Focused regressions

The [quote tests](../src/server/valuation/history/quote-safety.test.ts) vary
listings, dates, currencies, closes and provider errors. They check both
provider modes, backtracking, archive clearing and predecessor lookup across
years and the retention floor. They exercise pre-1970 prices, delayed series
expiry, failed field writes, a failed series cap and the 24-hour field limit.
The [listing tests](../src/server/valuation/history/listing-safety.test.ts)
check GBp versus GBP and partial pages with a later sole match or duplicate.
[Negative-cache tests](../src/server/valuation/history/negative-cache.test.ts)
exercise explicit FX and crypto no-data in both reader orders on both plans.
They also cover temporary gaps, stock backtracking and the publication boundary.
The [annual cache test](../src/server/period/cache/annual-publication.test.ts)
delays the last year across the January 1 publication and reads it again with a
different close. The
[continuation tests](../src/server/period/history/annual-continuation.test.ts)
distinguish a revision change during or between steps from a transient Redis
failure.

### Browser verification

All three local Chromium checks passed at `fb57a565d` with the same Redis app
role. The [hydration test](../e2e/tests/hydration.spec.ts) seeds 130 dates
requiring BTC/USD and USD/CHF. With an isolated E2E database, a private Redis
instance, `PERIOD_BASE_CACHE_ENV` and `PERIOD_READ_PROVIDER=restricted`, it
requires a real browser continuation before the Transactions grid loads. Redis
recorded one `GETDEL`, 260 `TS.ADD` calls and no ACL denials. The
[drill-down test](../e2e/tests/report-drilldowns.spec.ts) follows a five-year
gain/loss link across a year boundary to Transactions and back. The existing
monthly selector test checks ordinary SSR before hydration.

## Failed baselines on December 30, 2026

The [baseline](multi-year-read-baseline.csv) used `0073b79c1`. The
[second run](multi-year-read-results.csv) used the transfer-clearing change on
top of `1cf23c7fe`. Both used Node 26.15.1, PostgreSQL 17.12 and Redis 8.2.2 on
macOS arm64. Both baselines stubbed the provider functions and exact-date
storage. Each full matrix includes 230 requests with the same outcome counts. Of
84 cold reads, 60 completed and 24 failed. Another 12 diagnostic requests
failed. All 194 successful responses passed their completeness checks, including
all 84 repeats. No full-matrix request timed out. Cold failures on both large
profiles affected overview, annual and scoped History, gain/loss, Transactions
and fund details. The ledger passed.

The table shows the second run. Attempts and RSS are maxima across readers for
that window. A failed overview time measures rejection.

| Book      | Years | Cold successes | Peak cold attempts | Cold overview (ms) | Repeat overview (ms) | Peak RSS (KiB) |
| --------- | ----: | -------------: | -----------------: | -----------------: | -------------------: | -------------: |
| Sparse    |     1 |            7/7 |                 10 |             113.08 |                10.35 |         262544 |
| Sparse    |     3 |            7/7 |                 20 |              27.85 |                 8.21 |         253104 |
| Sparse    |     5 |            7/7 |                 26 |              26.26 |                 9.09 |         254784 |
| Sparse    |    10 |            7/7 |                 44 |              30.73 |                11.58 |         267088 |
| Busy      |     1 |            7/7 |                 80 |             301.41 |                84.97 |         253184 |
| Busy      |     3 |            7/7 |                226 |             445.73 |               372.22 |         348960 |
| Busy      |     5 |            1/7 |                250 |       593.11 (429) |               585.20 |         467984 |
| Busy      |    10 |            1/7 |                250 |      1078.75 (429) |              1236.87 |         558416 |
| Oversized |     1 |            7/7 |                 80 |             165.84 |               146.79 |         385424 |
| Oversized |     3 |            7/7 |                226 |             419.31 |               333.63 |         470032 |
| Oversized |     5 |            1/7 |                250 |       894.68 (429) |               624.03 |         497840 |
| Oversized |    10 |            1/7 |                250 |      1404.81 (429) |              1287.94 |         485968 |

The busy ten-year overview spent 250, 250 and 157 attempts in three separate
requests before completing. Its 13,389,896-byte base bypassed Redis again on
repeat, with 247 SQL events and zero provider attempts. The slowest successful
second-run read was the oversized ten-year gain/loss repeat (2,309.32 ms). The
largest response was ten-year Transactions on that book (12,986,341 bytes). Each
timing is one local observation. Machine load, cache population order and
concurrent quote reuse can affect the measurements.

### Transfer-clearing investigation

An earlier exploratory busy fixture (17,128 postings, before adding the Bitcoin
transfer) returned 503 after 60,087.95 ms on cold three-year fund page 0. It
recorded 86 SQL events and zero provider attempts. PostgreSQL was still
executing the nested crossing-booking predicate after 68 seconds. Booking and
Transaction had been auto-analyzed but Account had not. The request deadline is
cooperative and could not stop the active statement. This exploratory failure is
separate from the two analyzed matrices.

The
[new query](../src/server/period/transfer-clearing/period-transfer-clearing-buckets.server.ts)
groups each book's postings by transaction before filtering account types. It
pages through spans with a first date before the cutoff and last date on or
after it, then reads matching posted legs in the same snapshot. This uses the
existing book, transaction and date index without a schema change. It avoids the
nested relation predicate even above 1,000 spans.

The second CSV also includes eight focused reads on the final busy fixture. Cold
fund page 0 completed in 677.80 ms with fresh tables and 447.94 ms after
analyzing only Booking and Transaction. The fully analyzed matrix recorded
519.79 ms. All three used 97 SQL events and 208 attempts. These checks cover the
previously failing statistics conditions. They do not establish a general
speedup on analyzed books.

## Reproduce

Use Node 26, the workspace pnpm version, a local PostgreSQL maintenance database
with permission to create a disposable database, and Redis 8 with TimeSeries.
Put `redis-server` on PATH and set `PERIOD_READ_REDIS_MODULE` to the absolute
path of `redistimeseries.so` if the server does not load the module by default.
After `pnpm install --frozen-lockfile` at the repository root, run from
`apps/cashfolio-app2`. The default PostgreSQL listener is 127.0.0.1:5433. For
another local port, set `MUTATION_TEST_ADMIN_DATABASE_URL` to the local
maintenance database ending in `/postgres`.

```sh
PERIOD_READ_PROVIDER=range PERIOD_READ_BENCHMARK=1 pnpm test:mutations src/server/period/test-support/read-benchmark/multi-year-reads.integration.ts --reporter=verbose --silent=false
PERIOD_READ_PROVIDER=restricted PERIOD_READ_BENCHMARK=1 pnpm test:mutations src/server/period/test-support/read-benchmark/multi-year-reads.integration.ts --reporter=verbose --silent=false
```

The
[opt-in suite](../src/server/period/test-support/read-benchmark/multi-year-reads.integration.ts)
extends the [ten-year smoke test](#ten-year-overview-smoke-test). It runs
serially and reports one `BENCH` JSON record per request and a `TOTAL` per
completed read. It exits nonzero on budget or completeness failures. Append
`-t sparse`, `-t busy` or `-t oversized` to isolate a profile. For another
sample repeat the command in a fresh process. Keep the failed rows when
comparing results.

For the separate statistics check, add `PERIOD_READ_PLANS=1` before
`PERIOD_READ_BENCHMARK=1` in the same command. This runs only three-year fund
and overview reads. It disables auto-analysis on the disposable fixture's three
tables, first measures the new book and then analyzes Booking and Transaction.
The regular matrix explicitly analyzes all three tables.

The
[database fixture](../src/server/period/base-data/period-database.test-support.ts)
creates, migrates and drops a local database. The
[environment](../src/server/period/test-support/read-benchmark/environment.ts)
starts a private Redis process with persistence and TCP disabled. Only that
process receives cache resets. All financial data is synthetic. Authorization
and the server-function transport are stubbed. The actual validators, readers,
Prisma adapter, cache codecs, valuation logic and request budgets run locally.

[Deterministic fetch responses](../src/server/period/test-support/read-benchmark/http.ts)
replace all network access. Each cold start rotates the synthetic key to reset
local plan detection. Quotes equal 1. Marketstack pages contain up to 200
records. The restricted run returns plan error 105 for ranges. The suite checks
each physical request against the attempt ledger and rejects repeated provider
URLs. Provider usage writes are stubbed. The measurements exclude live provider
latency and commercial quotas.

The suite runs the [production cache](../src/server/valuation/cache.server.ts)
as `cashfolio-app`. RedisTimeSeries handles `TS.ADD`, `TS.RANGE` and
`TS.REVRANGE`. For older quotes, the
[archive](../src/server/valuation/archive.server.ts) uses `HSETEX` to publish
the price and block marker with their expirations, then `EXPIRE NX` to cap the
series lifetime. Reads use `HGET` and bounded `HMGET`. Keep the
[app permissions](#redis-deployment-check) unchanged. The suite verifies that
`MULTI` and `EXEC` are denied and fails on any logged ACL violation.

### Ten-year overview smoke test

For an overview-only check, use Node 26 and the same local PostgreSQL setup from
`apps/cashfolio-app2`. The
[fixture](../src/server/period/overview/multi-year-overview.integration.ts) uses
an in-memory cache and deterministic quotes, so it needs neither Redis nor
provider requests.

```sh
PERIOD_OVERVIEW_BENCHMARK=1 pnpm test:mutations src/server/period/overview/multi-year-overview.integration.ts --reporter=verbose --silent=false
```

The fixture times two `10y-2025` overview reads for a synthetic household with
transfers, holdings and multiple currencies. It checks equity booking counts
against PostgreSQL and reports Prisma model operations, serialization, cache
entries, JSON response size and peak RSS. A repeat with zero cache entries is
another cache miss.

### Reproduce the isolated server measurement

Use the local PostgreSQL and Redis setup above, with Playwright Chromium
installed. Run from `apps/cashfolio-app2` in a fresh process.

```sh
APP_ENVIRONMENT=e2e pnpm build:e2e
PERIOD_READ_MEMORY=1 pnpm exec vitest run --config vitest.mutations.config.ts src/server/period/test-support/read-benchmark/app-memory.integration.ts --reporter=verbose --silent=false
```

The
[browser probe](../src/server/period/test-support/read-benchmark/app-memory.integration.ts)
creates a disposable database and exposes its private Redis socket to the child
on loopback using the app ACL. It starts the built E2E server with a fresh
environment, synthetic identity and no external API keys. The
[E2E provider fixture](../src/e2e/period-memory.server.ts) rejects range
requests with plan error 105 and supplies day-dependent prices with six FX,
eight crypto and four equity decimal places. The server handles real HTTP,
validation, provider usage writes and response serialization. Chromium opens All
Time, waits for the annual chart and then opens the pinned Transactions grid in
the same process session. The probe checks History page count, transport sizes,
request time, attempts, checkpoint bytes, steps and expiry. It records `APP`
rows after each navigation. It never connects to a shared app instance.

## Cases and checks

The [fixtures](../src/server/period/test-support/read-benchmark/fixtures.ts)
start on January 1, 2015. Each has 47 accounts, CHF and USD, purchases and
sales, a Bitcoin transfer and a CHF transfer debited December 31 and credited
January 1. The sparse book has 69 transactions and 138 postings with alternate
years of zero grocery spending. The busy household has 8,416 transactions and
17,134 postings. The oversized variant pads 2025 transaction descriptions to
4,000 characters so even one year's base data exceeds 2 MiB.

Compare 2025, 2023–2025, 2021–2025 and 2016–2025. The single-year History
baseline uses the same annual endpoint for one point. It isolates read cost from
the Year page's comparison behavior.
[Reader assertions](../src/server/period/test-support/read-benchmark/readers.ts)
use all PostgreSQL postings loaded separately before timing.

- Check overview bounds, divisors, revision, equity count, income, expenses,
  groceries, skipped conversions and opening and closing net worth. Pending
  transfers retain their value in clearing.
- Check every annual date, total and grocery-scoped amount, closing net worth,
  scope, revision and completeness flags. The exclusive cursor is 2026.
- Match grocery ledger IDs and actual values, Apple execution IDs and closing
  lot quantity, and all transaction IDs, posting IDs and amounts. Both legs of a
  transaction that intersects the range belong in Transactions, including legs
  outside the window. A standalone January 2026 expense must be absent.
- Compare every repairs detail page with independently dated postings and
  amounts. Ten busy years require two pages of 50 and 10 rows.

The same commands now include both
[lifetime windows](#lifetime-checks-on-december-31-2026). Use
`-t 'lifetime busy'` to isolate a long profile. Moving presets use the UTC day
of the run, so their cutoffs, point counts and provider counts can change.

## Reading the measurements

[HTTP results](multi-year-read-http.csv) use the following
[measurement rules](../src/server/period/test-support/read-benchmark/measure.ts).

- `cold` starts with empty Redis for each reader and window. PostgreSQL, Node
  and OS caches are left running. The failed baselines retain the diagnostic
  `prime` rows. The current suite stops on any failed step. `repeat` reuses
  whatever was stored. `metrics` checks the fully cached History batch when the
  first repeat still computed metrics. `page` loads the next fund page in
  sequence.
- `step` counts separate server-function requests. A pending result contains
  only a token. The last row records total requests, attempts and elapsed
  milliseconds including response sizing and instrumentation. `ranges`, `pages`,
  `restrictions` and `singles` count successful range starts, extra pages,
  rejected range probes and day calls separately.
- `baseHits` and `hits` count validated base entries and History metrics.
  `baseBytes` is the largest newly encoded base entry in UTF-8 bytes, zero if
  none. An oversized repeat with zero base hits and another encoding is a
  bypass. Ledger and Transactions have no period base cache. `quotes` counts
  exact quote hits, including reads after a write in the same request.
- `ms` is wall time through reader completion or rejection, excluding response
  serialization, assertions and setup. `sql` counts Prisma query events on the
  reader client, including transaction statements. `attempts` is the distinct
  request ledger size including attempts inherited from shared jobs.
- `bytes` measures uncompressed JSON for a success or the error body for a
  failure. `rssKiB` is Node process RSS sampled by a separate worker every 2 ms
  and at request boundaries through response sizing. It includes the test
  process, retained encoded entries for size checks and earlier allocations.
  Brief peaks can be missed. PostgreSQL and Redis memory are separate.
