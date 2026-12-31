# Period Caching

Scope: `apps/cashfolio-app2`; source paths are relative to that app.

[Server functions](../server-functions.md) ·
[Architecture and ownership](../architecture.md)

## Period Caches

Cache key prefixes, current versions, and key builders are owned by
`src/shared/accounts/book-cache-keys.ts`. Family constants, version-independent
cleanup patterns, and book-ownership checks belong to the dependency-free
workspace package
[`@cashfolio/book-cache-contracts`](../../../../libs/book-cache-contracts/README.md),
consumed directly by the app and CLI through its compiled public export. Add new
book-scoped cache families to that package so restore and deletion cleanup stay
aligned; version bumps within existing families remain app-local and need no
cleanup list changes. User deletion cleans only the requested books across
environment namespaces and preserves global valuation caches.

- Period overview and history use a shared Redis-backed **non-valuation**
  base-data cache (`src/server/period/cache/period-base-data-cache.server.ts`)
  backed by an uncached loader module
  (`src/server/period/base-data/period-base-data-loader.server.ts`).
- Cached payload scope: DB-derived period inputs only (metadata, scoped raw
  bookings/transactions, raw balances, transfer-clearing buckets, and complete
  execution-residual candidate transactions).
- Excluded from cache payload: converted valuation outputs and exchange-rate
  results.
- History additionally uses a Redis-backed derived metrics cache
  (`src/server/period/cache/period-history-metrics-cache.server.ts`) for
  finalized scalar History point metrics. This cache sits above the base-data
  cache, so warm hits skip period snapshot loading, valuation conversion, and
  gain/loss recomputation for that point.
- The base-data cache is intentionally kept even with derived History metrics:
  Period overview still consumes the base-data payload directly, and History
  misses still benefit from cached DB-derived inputs.
- Returns, Gain/Loss and Period share the namespace and optional revision lookup
  in `src/server/book-cache/context.server.ts`. Required checks use
  `src/server/book-cache/revision.server.ts` with the caller's database client
  and propagate errors. Optional cache reads bypass Redis if the revision is
  unavailable. Snapshot queries read the revision alongside their inputs in one
  transaction. `src/server/book-cache/cleanup.server.ts` removes obsolete Period
  entries after commit. The Redis generation is only a cleanup hint.
  `PERIOD_BASE_CACHE_ENV` must be set when Redis caching is enabled; Fly
  deployments populate it from the Fly app/deployment environment so preview and
  staging apps can safely share one Redis instance.
- Redis key namespace includes deployment scope and the database-backed
  invalidation generation (`AccountBook.periodCacheRevision`):
  - Entry:
    `period:base:v14:{PERIOD_BASE_CACHE_ENV}:{accountBookId}:{generation}:{periodCacheKey}`
  - Index:
    `period:base:index:v14:{PERIOD_BASE_CACHE_ENV}:{accountBookId}:{generation}`
  - Cleanup hint (never used to determine cache validity):
    `period:base:generation:v1:{PERIOD_BASE_CACHE_ENV}:{accountBookId}`
- History metrics entry:
  `period:history:metrics:v19:{PERIOD_BASE_CACHE_ENV}:{accountBookId}:{generation}:{periodCacheKey}:{scopeKey}`
  History batches read `historyCacheVersions` with the book revision. Each point
  uses the latest boundary at or before its final month (December for annual
  points), or the base version before the first boundary. An empty, malformed or
  mismatched map falls back to the book revision. This preserves earlier results
  while refreshing balances, transfer clearing and gains from the earliest
  affected leg onward. Browser validation, shared work, base data, write checks
  and final batch verification still use the full book revision.
- Multi-year Period History prefixes the metrics scope key with `annual:` for
  both totals and selected scopes. Its options include missing-only and
  offsetting activity. Standalone History and prior-period comparisons use their
  existing keys. Incomplete points remain ineligible for reuse.
- Base-data v14 uses the effective book start for opening holdings in partial
  periods and includes equity subtypes on cash transaction legs. Report
  snapshots append `:report` to the Redis key and use a separate flag in the
  in-flight key. They include opening balances and clearing at the same book
  revision. History metrics v19 invalidates earlier entries that could lack
  information about skipped valuations. Cash Flow excludes manual adjustments
  and internal transfers and attributes exchange fees to their cash postings.
- Base-data v14 and History metrics v19 store monetary values as tagged exact
  decimal strings through `src/server/money-cache-codec.ts`
  (`{ __cashfolioDecimal: "..." }`). Dates retain their existing
  `{ __cashfolioDateMs: milliseconds }` representation. Reads reconstruct
  `MoneyDecimal` values; invalid decimal/date payloads are cache misses. Older
  snapshots are not reused; their entries and indexes expire after 24 hours.
  Account-book deletion cleans up both old and current cache versions.

- For preset periods (`mtd`, `ytd`, `last-month`, `last-year`), `periodCacheKey`
  uses resolved concrete ranges (`granularity:from:to`) to avoid key aliasing
  across day/month boundaries.
- Fixed and lifetime multi-year requests use the normalized request, UTC book
  start and resolved first and last days for both in-flight and Redis keys. This
  preserves the requested span even when a short book yields identical dates.
  Capture the UTC day before the first lookup and use it throughout the
  snapshot. Validate the full selection against that resolution on reads and
  writes. Display units do not affect the key. All Time advances daily, All
  Complete Years at UTC New Year. Keep distinct pins even for matching dates.
  Partial annual points use the pinned bounds and the book revision in their
  metrics keys.
- For explicit current periods (`YYYY-MM` for current month, `YYYY` for current
  year), `periodCacheKey` includes a UTC-day suffix
  (`{periodValue}:{YYYY-MM-DD}`) so day rollovers do not reuse stale cache
  entries. Historical calendar months and years omit the day suffix.
- For explicit rolling periods (`12m-YYYY-MM`), both the in-flight and Redis
  keys include the current UTC month. Even a link ending before the book began
  can change its effective range when the book's first month closes.
- TTL: 24 hours. PostgreSQL statement triggers advance the affected account
  books' UUID revisions on Account, AccountGroup, Transaction, and Booking
  inserts/updates/deletes. A settings trigger also advances the revision when
  reference currency or start date changes. The revision commits or rolls back
  with the write, including writes from seed scripts and administrative tools.
- Standalone cache lookups read the committed revision from PostgreSQL,
  including warm hits. History batches reuse the revision from their authorized
  database context and read all point entries with one Redis `MGET`. Entries
  retain the same per-payload size limit, validation, and Decimal decoding. Warm
  batches do not query the revision per point; misses retain a revision check
  before writes, and the handler checks the revision again before returning the
  batch. If a standalone revision read fails, both Redis reads and writes are
  bypassed. Inflight loads are scoped by revision, so a request after a commit
  cannot join a pre-commit load. Every application process uses the same
  authoritative database revision when choosing cache keys.
- Mutation handlers retain best-effort Redis cleanup through the previous
  base-data index. The cleanup hint is updated before deletion. Redis outages,
  failed cleanup, and process crashes after commit cannot make old cache keys
  valid again; obsolete entries expire naturally. Derived History entries also
  expire naturally.
- Account/transaction mutation handlers retry only rolled-back database
  conflicts, up to three attempts with 100 ms and 200 ms waits. Settings updates
  and book/user deletion use the same helper. Authorization runs before
  retrying; Redis cleanup, Logto calls, and session changes are outside the
  retry loop. This handles book/child deadlocks introduced by the revision
  triggers without replaying committed writes or external effects.
- History metrics entries are written only when every valuation dependency came
  from identity conversion or stable Redis TimeSeries hits covering the
  requested day or the publication-window cutoff. Temporarily backtracked older
  quotes are classified as fallback and do not qualify. Metrics that needed
  provider fetches, short-lived fallback entries, or missing valuation results
  are returned but not persisted as derived History metrics. A skipped flow or
  closing valuation also prevents reuse, even without a rate lookup.
- New v19 History metrics include an absolute `validUntil` time. The upper bound
  is 24 hours from calculation start. During the pre-publication window, entries
  expire at the upcoming UTC publication cutoff. Older entries without expiry
  metadata still support Redis hits but cannot seed browser reuse. An expired or
  malformed timestamp causes a miss. Shared calculations return cache
  eligibility to each subscriber. In-flight keys include the publication cutoff
  so a later request cannot join an earlier calculation across publication.
- History can retain eight completed datasets in browser memory. Every batch
  supplies the authenticated user, revision, UTC day, publication cutoff and
  earliest reuse expiry. The browser takes the minimum across all batches,
  capped at 15 minutes from the first batch. A provisional or missing valuation,
  including in the opening balance, prevents reuse. On re-entry
  `validateHistoryVisit` reauthorizes the book and checks its committed
  revision. The browser compares the server identity, calendar and server time
  before publishing. The reuse deadline also stops at midnight UTC or the next
  publication. To account for device sleep or clock adjustments during
  validation, the browser adds the larger of the wall-clock and monotonic
  elapsed times to the server timestamp before checking expiry. Reloads,
  sign-out navigation and tab closure discard the cache.
- `HISTORY_PERF_LOG=1` enables per-request timing for authorization, context,
  metric and base-cache reads, base data, valuation, assembly, opening balances,
  cache serialization, response mapping and final revision verification.
  Diagnostics include Prisma model operation counts and elapsed times, valuation
  source counts, cache hits, misses, uncacheable points and batch wall time.
  `calculationMs` sums point valuation and assembly times. The separate
  `baseData` operation measures both shared and individual snapshot loads. Model
  operations can issue multiple SQL statements. Timings overlap across nested
  stages and up to four concurrent points. Shared work is measured in its
  initiating request. Logs exclude query arguments, IDs and financial values.
- `updateAccountBookSettings` (`src/server/accounts/settings/handlers.ts`) also
  invalidates period caches when `referenceCurrency` or `startDate` changes.
- When `startDate` changes via `updateAccountBookSettings`, all bookings in
  transactions containing an `OPENING_BALANCES` booking are shifted to the day
  before the new start date, preserving the opening-balance date invariant.

### Defensive cache reads

Book-scoped period and account gain/loss caches use
`src/server/money-cache-read.ts` for bounded UTF-8 reads, JSON/Decimal/date
decoding, and payload-specific validation. Missing, oversized, malformed, or
structurally invalid entries are cache misses. Object validators require a
type-compatible check for every field, including optional fields, so payload
type changes require corresponding validator updates. Period base snapshots
validate nested collections and match the requested book and period; History
metrics enforce their 512 KiB limit before parsing. The shared failure reporter
warns once per fixed operation per process and preserves resource cancellation
errors. Revision checks, publication windows, watermarks, TTLs, and persistence
eligibility remain domain-owned. Valid current payloads retain their keys and
wire format; no cache generation bump is required.
