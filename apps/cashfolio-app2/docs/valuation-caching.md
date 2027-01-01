# Valuation Caching

Scope: This document describes the current valuation caching mechanism in
`apps/cashfolio-app2`. Unless noted otherwise, paths are relative to that app
directory.

## Why This Exists

Valuation lookups are needed to convert:

- currency balances
- cryptocurrency balances
- security quantities

into an account book's reference currency. External providers can be slow,
rate-limited, or missing data for specific dates. The caching design optimizes
for:

- low repeated provider calls
- deterministic daily (UTC) pricing lookup
- graceful behavior when Redis or providers are unavailable

## Where Valuation Is Used

Primary consumers:

- `src/server/accounts/queries/reference-balance-valuation.server.ts`
  - account tree reference balances
  - backs the `getAccountReferenceBalances` lazy hydration endpoint exposed by
    `src/server/accounts/accounts-queries.ts`
- `src/server/period/history/period-history-point-metrics.server.ts`
  - History point valuation conversions
  - exposes internal source metadata so derived History metrics are cached only
    when all valuations came from identity conversion or Redis TimeSeries

Exchange-rate entry points:

- `src/server/valuation/rate-lookups.server.ts`
  - `getCurrencyExchangeRate`
  - `getCryptocurrencyToCurrencyExchangeRate`
  - `getSecurityToCurrencyExchangeRate`
  - internal `*Details` variants return the same rate plus source metadata

## Caching Layers

There are five complementary layers:

1. Request-local Promise memoization
2. Redis TimeSeries daily rates
3. Redis fallback key-value cache for backtracked results and explicit no-data
4. Redis miss-attempt cooldown cache for day-level misses
5. Per-user in-flight provider fetch deduplication (per series/day)

```mermaid
flowchart LR
  A["Accounts server functions"] --> B["Request-local Promise maps"]
  B --> C["rate-lookups.server.ts"]
  C --> D["getRateWithBacktracking(...)"]
  D --> E["Redis TimeSeries daily series"]
  D --> F["Redis fallback key-value entries"]
  D --> H["Redis miss-attempt cooldown entries"]
  D --> I["Per-user shared provider job"]
  I --> G["Provider APIs"]
  G --> D
  E --> D
  F --> D
  H --> D
```

## Request-Local Memoization

This deduplicates identical lookups during a single server-function execution.

- `src/server/valuation/reference-conversion.server.ts`
  - Ledger, Transactions, Gain/Loss and Period reuse rates by normalized unit,
    reference currency and UTC day. Detailed lookups retain source metadata.
- `src/server/valuation/balance-rates.server.ts`
  - Uses per-request maps for currencies, cryptocurrencies, and securities.
  - For account reference balances, all lookups use `today`, so memoization keys
    do not need an explicit date.

This layer is in-memory only and is cleared after each request.

Provider fetches and the period base-data, History metrics, and account
gain/loss summary and basis caches share in-flight jobs across requests from the
same verified application user. Each job owns its cancellation signal, fixed
deadline, attempt ledger, and mutable valuation maps; it never borrows the
initiating request's context or pending History rate promises. A caller can stop
waiting independently while other subscribers retain the shared work. The last
departing subscriber aborts the job. Different users cannot join the same job,
and every caller must authorize its own book access before joining. Completed
Redis results remain shared under their existing keys. See
[Resource limits](resource-limits.md) for nested attempt accounting, late joins,
and the separate job/caller limits.

## Historical Publish Window

Implementation:

- `src/server/valuation/rate-lookups.server.ts`
- `src/server/valuation/date-utils.ts`
- `src/server/valuation/constants.ts`

Valuation lookups compute one shared `latestFetchableDate` per top-level request
and pass it into all nested lookups. This avoids mixed decisions near daily
provider publication boundaries.

Defaults:

- `HISTORICAL_DATA_DAY_LAG = 1`
- `HISTORICAL_DATA_AVAILABLE_AT_UTC_MINUTE = 5`

Meaning:

- at/after `00:05 UTC`, latest assumed-available day is `today - 1 day`
- before `00:05 UTC`, latest assumed-available day is `today - 2 days`

If a request date is newer than this cutoff, backtracking starts from the cutoff
instead of probing future-unavailable days.

## Redis TimeSeries Cache (Primary Historical Cache)

Implementation: `src/server/valuation/cache.server.ts` (`getCachedRate`,
`storeCachedRate`)

- Daily bucket timestamp: `Date.UTC(year, month, day)` from
  `toSeriesTimestamp(...)`.
- Reads:
  - First tries exact day hit via `TS.RANGE key timestamp timestamp`.
  - If not found, reads newest prior point via `TS.REVRANGE key - timestamp`.
- Writes:
  - `TS.ADD` with `ON_DUPLICATE LAST`
  - retention: `VALUATION_SERIES_RETENTION_MS = 10 years`

### Series Key Formats

- Currency (USD base to target):
  - `valuation:currencylayer:USD:<TARGET_CURRENCY>`
- Cryptocurrency (USD per crypto):
  - `valuation:coinlayer:USD:<CRYPTO_SYMBOL>`
- Security close price in trade currency:
  - `valuation:marketstack:<SYMBOL>:<TRADE_CURRENCY>`

Defined in `src/server/valuation/keys.ts`.

## Redis Fallback Cache (Backtracking Shortcut)

Implementation: `src/server/valuation/cache.server.ts`
(`getBacktrackedFallbackFromCache`, `storeBacktrackedFallbackInCache`,
`clearBacktrackedFallbackFromCache`)

When a request needed backtracking to find a usable older value, the result is
stored under a fallback key scoped to the exact requested timestamp. This avoids
repeating API backtracking for near-term repeated requests.

### Fallback Key Formats

- Currency:
  - `valuation:currencylayer:fallback:USD:<TARGET_CURRENCY>:<REQUESTED_TIMESTAMP>`
- Cryptocurrency:
  - `valuation:coinlayer:fallback:USD:<CRYPTO_SYMBOL>:<REQUESTED_TIMESTAMP>`
- Security:
  - `valuation:marketstack:fallback:<SYMBOL>:<TRADE_CURRENCY>:<REQUESTED_TIMESTAMP>`

### Fallback Payload Types

- `{ kind: "rate", rate, sourceTimestamp }`
  - TTL: `BACKTRACKED_FALLBACK_TTL_SECONDS = 3600` (1 hour)
- `{ kind: "noData" }`
  - TTL: `BACKTRACKED_NO_DATA_FALLBACK_TTL_SECONDS = 3600` (1 hour)

Backward compatibility is preserved for older entries missing `kind` (treated as
`rate` entries when `rate` and `sourceTimestamp` are present).

## Redis Miss-Attempt Cooldown Cache

Implementation: `src/server/valuation/cache.server.ts`
(`getRecentMissForSeriesTimestamp`, `storeMissedAttemptForSeriesTimestamp`,
`clearMissedAttemptForSeriesTimestamp`)

This cache suppresses repeated provider calls for a series/day that recently
returned no usable result during backtracking.

- key format:
  - `valuation:miss-cooldown:v2:<SERIES_KEY>:<TIMESTAMP>`
- value:
  - `noData` for explicit no-data, `unavailable` for an unusable quote. Ordinary
    and fixed multi-year reads share the day marker. Explicit no-data stops FX
    and crypto lookups even if the other reader cached a temporary rate. Stocks
    continue backtracking for either kind. A concurrent `unavailable` write
    cannot replace `noData`. Prior untyped markers expire on the original
    schedule and cannot suppress a probe.
- TTL:
  - `MISSED_ATTEMPT_COOLDOWN_TTL_SECONDS = 3600` (1 hour)
- lifecycle:
  - written when provider result is `NO_DATA_FETCH_RESULT` or `null`
  - cleared when a numeric rate is successfully fetched for that day

## How The Three Caches Differ

| Cache         | Main purpose                                              | Key scope                       | Stored value                               | Lifetime                    |
| ------------- | --------------------------------------------------------- | ------------------------------- | ------------------------------------------ | --------------------------- |
| TimeSeries    | Historical price/rate source of truth                     | `series + day timestamp`        | Numeric daily rate                         | Long retention (`10 years`) |
| Fallback      | Fast answer for one requested day after backtracking      | `series + requested timestamp`  | `{ kind: "rate" }` or `{ kind: "noData" }` | Short TTL (`1 hour`)        |
| Miss-cooldown | Prevent repeated failed provider calls for one probed day | `series + probed day timestamp` | `noData` or `unavailable`                  | Short TTL (`1 hour`)        |

Plain-language summary:

- TimeSeries answers: "What historical numeric rates do we have?"
- Fallback answers: "What should we return for this requested day right now?"
- Miss-cooldown answers: "Should we skip retrying this provider day for now?"

Identity conversions and stable TimeSeries hits are eligible for derived History
metrics and Accounts-list G/L summary caching. `timeSeries` means an exact
requested-day hit or a cached quote covering
`min(requestedDay, latestFetchableDay)`. If newer probes fail, hit cooldowns, or
exhaust the search window, an older TimeSeries quote is classified as
`fallback`, including on the first request before its fallback entry exists. Its
storage in TimeSeries does not make the requested valuation stable. One-hour
fallback entries, these temporarily backtracked quotes, and provider results can
still answer the current request, but derived results using them are not
persisted.

## Core Lookup Algorithm

Implementation: `src/server/valuation/backtracking.server.ts`
(`getRateWithBacktracking`)

Behavior for a request date:

1. Normalize to UTC day timestamp.
2. Clamp probing start date to `min(requestedDate, latestFetchableDate)`.
3. Try TimeSeries cache.
4. If exact-day hit:
   - clear stale fallback key
   - return rate
5. If cached prior point is already new enough for the clamped start date:
   - clear stale fallback key
   - return cached prior rate
6. If fallback key exists:
   - `kind: "rate"`: return the fallback unless the latest probe has explicit
     no-data for FX or crypto
   - `kind: "noData"`:
     - return `null` when `stopOnExplicitNoData = true`
     - otherwise clear fallback and continue
7. Backtrack day-by-day up to `MAX_BACKTRACK_DAYS` (30):
   - if an older cached TimeSeries point is now in range, reuse and store
     fallback `kind: "rate"` with source `fallback`
   - if the probed day has explicit no-data, stop for FX or crypto
   - for any other cooldown skip the call and continue backtracking
   - otherwise call provider via in-flight dedup map (`series + timestamp`)
   - on numeric rate:
     - store in TimeSeries
     - clear miss-cooldown key for that day
     - if backtracked day is older than requested day, store fallback rate
     - if exact day, clear fallback
     - return rate
   - on explicit no-data sentinel:
     - store miss-cooldown key for that day
     - usually store fallback `kind: "noData"` and return `null`
     - for securities only (`stopOnExplicitNoData = false`), continue
   - on `null`:
     - store miss-cooldown key for that day
     - continue backtracking
8. If loop ends and an older cached TimeSeries point exists, store fallback and
   return it with source `fallback`.
9. Otherwise return `null`.

```mermaid
flowchart TD
  A["Request valuation for day D"] --> B["Compute requestedTimestamp"]
  B --> C["Clamp to latestFetchableDate"]
  C --> D["Read TimeSeries cache"]
  D --> E{"Exact day cached?"}
  E -->|Yes| F["Clear fallback key and return rate"]
  E -->|No| G{"Cached prior point covers clamped day?"}
  G -->|Yes| H["Clear fallback key and return cached prior rate"]
  G -->|No| I["Check fallback key"]
  I --> J{"Fallback hit?"}
  J -->|Rate| K["Return fallback rate"]
  J -->|NoData + stop| L["Return null"]
  J -->|NoData + continue or miss| M["Backtracking loop"]
  M --> N{"Miss cooldown key exists?"}
  N -->|NoData + stop| L
  N -->|Other cooldown| O["Skip provider call and step back 1 day"]
  N -->|No| P["Fetch provider via in-flight dedup map"]
  P --> Q{"Result type"}
  Q -->|Number| R["Store TimeSeries, clear miss cooldown, update/clear fallback, return"]
  Q -->|NoData| S["Store miss cooldown; fallback noData or continue"]
  Q -->|Null| T["Store miss cooldown and continue"]
  O --> M
  S --> M
  T --> M
```

## In-Flight Provider Dedup

Implementation: `src/server/valuation/backtracking.server.ts` and
`src/server/shared-resource-work.server.ts` (`createUserScopedSharedWork`)

Within one server process, provider calls are deduplicated by:

- key: verified application user ID plus `<seriesKey>:<timestamp>`
- behavior: concurrent authorized callers subscribe to one detached job
- cleanup: remove the job on settlement or when all subscribers leave; remove
  empty user registries and never admit a new subscriber to aborted work

The factory is re-exported through `src/server/resource-context.server.ts`.
Unbound HTTP requests retain request-local maps; context-free background callers
use a separate map and cannot join authenticated jobs. This layer removes
settled jobs; the bounded resource-context memo retains successful probes within
the owning request/job. Shared job limits stay fixed when another caller joins.

## Provider Semantics and Cache Impact

Implementation:

- `src/server/valuation/providers.server.ts`
- `src/server/valuation/provider-response-parsers.ts`
- `src/server/valuation/provider-logging.ts`
- `src/server/valuation/provider-usage.server.ts`

Provider behavior:

- Currencylayer (`fetchUsdToCurrencyRateFromCurrencyLayer`)
  - returns USD->target currency rate
  - explicit no-data is mapped to `NO_DATA_FETCH_RESULT`
- Coinlayer (`fetchUsdPerCryptocurrencyRateFromCoinLayer`)
  - returns crypto->USD rate
  - explicit no-data is mapped to `NO_DATA_FETCH_RESULT`
- Marketstack (`fetchSecurityPriceFromMarketstack`)
  - returns security close in account trade currency
  - retries `429` up to 3 times with 1-second delay outside fixed multi-year
    reads
  - explicit no-data is mapped to `NO_DATA_FETCH_RESULT`
  - checks symbol, date, `price_currency` and legacy currency fields on each
    listing. Mixed-case units retain their meaning. For example, `GBp` cannot
    supply a `GBP` close. Mismatches are unusable (`null`). A second matching
    close makes the response ambiguous and fails the request.
  - a single probe rejects incomplete pagination before selecting a price or
    recording a miss. The grouped History adapter validates and loads all
    advertised pages, including on day-only plans.
  - non-positive close prices are treated as unusable (`null`)

Provider calls are logged with sanitized context so API keys are never logged.

## Provider Usage Accounting

Implementation:

- `src/server/valuation/provider-usage.server.ts`
- `src/server/valuation-provider-usage.ts`
- `src/routes/admin/valuation-provider-usage/route.tsx`

Every real external provider HTTP attempt is recorded in Postgres as a
`ValuationProviderRequest` row. Cache hits, fallback hits, miss-cooldown skips,
identity conversions, and in-flight dedup waiters are not counted in provider
usage because they do not call an external provider.

Recorded fields include provider, unit type, outcome, request reason, valuation
date, unit identifiers, HTTP status, duration, retry count, and a sanitized
error message when one is available. API keys and token-like values are redacted
before they can be persisted. Sanitized messages are capped at 2,000 characters
for new records; existing messages are not rewritten.

Request reasons distinguish why the provider attempt happened:

- `INITIAL_PROBE` - the first real provider attempt for a lookup
- `BACKTRACK_PROBE` - an older-day provider attempt during backtracking
- `RATE_LIMIT_RETRY` - a Marketstack retry after a rate-limited attempt

Usage writes are best-effort, with a one-second caller deadline including client
loading, pool acquisition, and the insert. A dedicated, reused single-connection
accounting pool has a 250 ms connection/acquisition limit and a 750 ms driver
query limit, isolated from the application's normal database pool. Inserts use
transaction-local 500 ms statement and 250 ms lock timeouts in a bounded
transaction. If recording fails or times out, valuation continues and a fixed
warning (without raw database errors) is logged once per server process. Late
write failures remain handled; the caller deadline does not leave unhandled
promise rejections.

Provider JSON parsing and interpretation are guarded together. Malformed
Currencylayer/Coinlayer responses are recorded once as `PROVIDER_ERROR`, just
like Marketstack parse failures, before the original error propagates.

The Admin `Valuation Cache` page answers "what valuation data is cached in
Redis?" The Admin `Provider Usage` page answers "how often did we call external
providers, and why?"

Both valuation-cache server functions require the Admin role before accessing
Redis, including when called directly without loading the Admin page. Ordinary
signed-in users receive a `403 Forbidden` response even when Redis is
unavailable.

### Raw request retention

Raw requests are retained for 90 elapsed days, based on `requestedAt`, not the
valuation date. A recently requested historical valuation therefore remains
visible. The standalone `src/provider-usage-cleanup/cli.ts` captures one UTC
cutoff and deletes rows strictly older than that cutoff (the boundary is kept).
It uses the timestamp index and oldest-first batches of 1,000, committing every
batch independently. There is no retention work in the valuation request path.

Each run has a five-minute work budget, with bounded database transactions and
lock waits. Unfinished cleanup or a database error fails the command; committed
batches remain deleted and subsequent runs safely resume. Missed schedules
require no special catch-up because every overdue row is eligible each run.
PostgreSQL autovacuum reclaims dead tuples for reuse; deleting rows does not
guarantee the on-disk table size immediately shrinks. Cleanup reports table plus
index bytes with `pg_total_relation_size` for monitoring, not a size limit.

GitHub Actions runs cleanup daily in production and staging, with results in
workflow logs and summaries. See
[Deployment](deployment.md#provider-usage-cleanup) for execution, manual
triggers, and rollout requirements. Long-term aggregates and automatic
notifications are not part of this retention mechanism.

## Conversion Formulas (After Cached Lookup)

Implementation: `src/server/valuation/rate-lookups.server.ts`

- Currency:
  - `source -> target = (USD->target) / (USD->source)`
- Cryptocurrency:
  - `crypto -> target = (crypto->USD) * (USD->target)`
- Security:
  - `security -> target = (securityPrice in tradeCurrency) * (tradeCurrency->target)`

All symbols/currencies are normalized to uppercase before key creation and
lookup.

## Security-Specific Behavior

`getSecurityPrice(...)` calls `getRateWithBacktracking` with
`stopOnExplicitNoData: false`.

This means security valuations continue searching older days even when the
provider says the requested day has explicit no data, which is common around
non-trading days.

```mermaid
flowchart TD
  A["Provider returns explicit NO_DATA for security day"] --> B["stopOnExplicitNoData is false"]
  B --> C["Continue backtracking to prior UTC day"]
  C --> D["Found numeric price?"]
  D -->|Yes| E["Store TimeSeries point and fallback rate"]
  D -->|No| F["Continue until max backtrack window"]
```

## Constants That Control Behavior

Defined in `src/server/valuation/constants.ts`:

- `BASE_CURRENCY = "USD"`
- `MAX_BACKTRACK_DAYS = 30`
- `HISTORICAL_DATA_DAY_LAG = 1`
- `HISTORICAL_DATA_AVAILABLE_AT_UTC_MINUTE = 5`
- `VALUATION_SERIES_RETENTION_MS = 10 years`
- `BACKTRACKED_FALLBACK_TTL_SECONDS = 3600`
- `BACKTRACKED_NO_DATA_FALLBACK_TTL_SECONDS = 3600`
- `MISSED_ATTEMPT_COOLDOWN_TTL_SECONDS = 3600`
- Request timeouts (ms):
  - `CURRENCYLAYER_TIMEOUT_MS = 10000`
  - `COINLAYER_TIMEOUT_MS = 10000`
  - `MARKETSTACK_TIMEOUT_MS = 10000`

## Failure and Degradation Model

### Redis disabled or unavailable

Implementation: `src/redis.server.ts`

- Missing `REDIS_URL` logs one warning and returns `null` client.
- Redis connection failures log one warning and return `null` client.
- Valuation still works by calling providers directly; only cache benefits are
  lost.

### Cache read/write failures

Implementation: `src/server/valuation/cache.server.ts`

- Cache read failures degrade to provider lookups.
- Fallback cache read/write/delete failures are logged and ignored.
- Miss-cooldown cache read/write/delete failures are logged and ignored.
- Warnings are throttled with in-process boolean guards to avoid log spam.

### Provider/API failures

- Unexpected provider errors are thrown from provider helpers.
- Top-level valuation functions catch and log these errors, then return `null`
  so callers can continue rendering without crashing.

## Environment Requirements

Required for full valuation behavior:

- `CURRENCYLAYER_API_KEY`
- `COINLAYER_API_KEY`
- `MARKETSTACK_API_KEY`
- `REDIS_URL` (Redis with TimeSeries support)

Without provider keys in normal runtime, related conversions return `null` and
log a one-time warning. E2E builds use a fallback mock key when a configured key
is absent and always intercept provider requests. These builds require
`APP_ENVIRONMENT=e2e` and loopback configuration at startup; runtime settings
cannot enable mock keys or provider interception in normal builds.

## Practical Notes for Contributors

- Do not edit key formats casually. Existing cache history and fallback keys
  depend on stable naming in `src/server/valuation/keys.ts`.
- Keep `latestFetchableDate` logic (`getLatestAssumedAvailableHistoricalUtcDay`)
  aligned with provider publish behavior.
- Keep date handling on UTC day boundaries (`toSeriesTimestamp`, `toUtcDay`).
- If tuning backtrack or TTL constants, update:
  - `src/server/valuation/constants.ts`
  - this document
  - tests in `src/server/valuation/backtracking.server.test.ts` as needed

## Historical series loading for account returns

`src/server/valuation/history/` plans raw series across composite conversions
and canonical account/group/footer memberships. Each batch reads one `TS.RANGE`,
one predecessor `TS.REVRANGE`, and one coverage key per distinct raw
series/window, then performs binary searches and Decimal conversion in memory.
USD/CHF is shared by security, crypto, and foreign-currency conversions. No
per-date `EXISTS` or fallback-key traffic is needed.

Missing history uses bounded provider ranges: Marketstack paginated EOD and the
Currencylayer/Coinlayer timeframe APIs where the existing subscription permits.
An explicit unsupported-feature response caches capability by provider/API-key
fingerprint for 24 hours and selects grouped per-date requests. Authentication,
quota, HTTP, and transient failures remain failures, with bounded retries; no
subscription upgrade is requested. Requests retain cancellation, timeout,
provider-attempt budgets, and four-task concurrency.

Coverage proofs in a bounded sorted set
(`valuation:coverage:v2:<raw-series-key>`) identify symbol, currency, inclusive
dates and publication cutoff. They are written only after all pages, currencies,
symbols, dates, prices, and pagination are validated and every quote write
completes. Atomic `ZADD`/`ZREM` operations need only the existing read/write
Redis ACL; no Lua, transactions, or permission changes are required. Truncation
and failed pages create no proof, including a no-data response before the
advertised pagination total is reached. Quote writes and their coverage proofs
share one failure boundary: failed quote persistence skips Redis proof writes
while retaining the bounded local fallback. Quotes fetched again are persisted
even when present locally, since local data may survive a failed Redis write.
Malformed provider responses are recorded once as provider errors. A proof lets
backtracking skip verified empty dates without guessing from weekdays. Exact
quotes remain stable TimeSeries dependencies; carried quotes are `covered`
dependencies whose validity includes the proof expiry. Explicit provider no-data
retains the existing security-versus-FX/crypto behavior. Coverage lasts at most
24 hours (explicit no-data one hour), with a bounded 15-minute process-local
fallback.

Operational clearing must call `clearHistorySeries`, which removes the raw price
series, its older archive, its coverage proof and local fallback together. A
whole valuation-cache clear must include `valuation:coverage:*` and
`valuation:archive:*` and restart processes to discard local fallbacks. Never
clear prices while leaving their gap proofs behind. Book/user deletion keeps
these global valuation keys and removes all book-scoped return
summary/work/artifact versions. Version 6 isolates plans and derived results
that include pre-start execution dependencies; plan artifacts use v4, result
artifacts use v3, and the transaction basis stays v1. Work contexts include the
plan version so earlier planning continuations restart. Global historical quotes
and coverage proofs are not cleared by this change. Restored books receive fresh
revision-bound work.

Return summary v6 retains stable results for 24 hours. Temporary complete
results expire no later than their earliest dependency or the original 15-minute
work lifetime. Cache reads do not extend expiry. Missing quotes and request
failures cannot establish successful long-lived summary entries. Mutable work
envelopes, immutable transaction/planning artifacts, and completed membership
results use separate bounded entries, so resuming does not serialize accumulated
prices.

Null, zero and negative Marketstack closes leave the affected dates unproven.
The loader keeps valid quotes and coverage for other dates and rechecks the
affected dates with grouped single-day probes. If a probe also returns a null or
non-positive close, the loader records a `temporary` miss for one hour and looks
back for an earlier price. Any dependent summary expires within the 15-minute
work lifetime. Quotes in another currency remain unproven and are checked
individually. Malformed responses still fail. An incomplete range cannot
establish a long-lived cache entry for a missing quote.

## Fixed multi-year reads

The same pricing rules apply to both lifetime presets and their exact-date
links. Each annual page binds its own quote continuation to the lifetime pin,
cursor, scope and revision. Pre-1970 dates skip TimeSeries, which rejects
negative timestamps, and use the archive. See the
[lifetime reader checks](multi-year-read-benchmarks.md).

Overview, fund details, gain/loss, Transactions, ledger pages and annual report
History share the
[same probe queue](../src/server/valuation/history/probe.server.ts). Each reader
requests prices as its original calculation encounters them. The queue replaces
only the raw provider probe on a miss. The existing engine still applies
publication limits, backtracking, fallback cooldowns, Decimal conversion and
FIFO. Neither a calendar boundary nor a continuation splits the accounting
calculation.

The queue uses the Accounts Returns historical HTTP adapter and capability
cache. Each raw series loads at most 365 dates at a time, aligned to January 1
and capped at publication. Single dates, including December 31 of a leap year,
use day probes. Validated Marketstack gaps allow backtracking. Unusable quotes
and absent FX or crypto symbols on validated dates need individual checks. Only
explicit plan restrictions disable ranges. Incomplete pages, throttling and
other provider errors fail the read. The queue never turns those failures into
missing quotes.

Requested samples older than the 3,650-day window use one Redis 8 hash
`valuation:archive:v3:<raw-series-key>` per series. The
[archive](../src/server/valuation/archive.server.ts) stores each UTC day number
and a marker for its 1,024-day block in one `HSETEX` command. Both fields expire
after 24 hours even if the writer stops immediately. A separate
`EXPIRE 86400 NX` caps the whole hash without renewing an existing deadline. A
failed field write publishes nothing. A failed key expiry leaves only
individually expiring fields. Readers never delete data. The new namespace
ignores earlier TimeSeries archives.

An exact lookup uses `HGET`. On a miss, `HMGET` searches the eligible days in
descending order and uses block markers to skip empty spans. Each call requests
at most 1,024 fields. All commands use the existing Redis app permissions.
Samples from widely separated years cannot evict one another. A lookup without a
sufficiently recent main sample also checks the archive for the latest eligible
predecessor. This includes requests just above the retention floor. Temporary
fallback keys append `:report:<latest-fetchable-timestamp>` so a carried close
cannot hide a newly published quote. Ordinary provider reads also isolate dates
beyond publication with an `:as-of:<latest-fetchable-timestamp>` suffix.

Each [server step](../src/server/valuation/history/work.server.ts) authorizes
the book again. Before a fetch it reserves room in the 250-attempt ledger for a
day, timeframe or every possible stock page and stops starting batches with 25
seconds or less left on the original 60-second deadline. Hard budget errors
still fail. Completed quotes and validated gaps can move to another instance
through a one-use Redis checkpoint. Its key binds the authenticated user,
normalized reader inputs (including book, span or cursor, scope and page), book
revision, UTC day and publication. A changed binding cannot consume another
read's token. Recheck the revision and calendar before publishing progress or a
result.

Only an opaque continuation crosses the wire until the original reader can
finish. The browser automatically requests the next step and stops on
cancellation or failure. Shared storage is necessary only when a step must
continue. Missing, expired or oversized work fails closed. The limits are 128
steps, 15 minutes from the first step and 2 MiB per checkpoint. No sticky
sessions or unbounded local checkpoints are needed. History still uses its
completed metrics cache. During a multi-year read the annual calculations share
the owning request's price queue, keeping mutable progress out of other readers'
in-flight jobs.

Annual History requests carry the overview revision. After authorization the
server checks it before consuming a continuation, against the loaded context and
before saving progress or returning a result. A change triggers
`history_revision_changed` and **Reload Dashboard**. Transient storage failures
still offer **Retry**. Annual metrics use the step's original publication. Their
lifetime ends by the next publication and a year started after that cutoff
cannot write a stale entry.
