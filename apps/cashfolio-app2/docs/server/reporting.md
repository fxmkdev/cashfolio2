# Reporting

Scope: `apps/cashfolio-app2`; source paths are relative to that app.

[Server functions](../server-functions.md) ·
[Architecture and ownership](../architecture.md)

## Income, Expenses and refunds

Income and Expenses show positive amounts in reports. A period with no activity
shows zero. A missing conversion can make an amount unavailable or partial. Keep
that distinction even when a small amount rounds to zero.

The ledger stores Income as credits (negative values) and Expenses as debits
(positive values). Transaction validation enforces those directions. Reporting
negates Income bookings and keeps Expense bookings as recorded. Savings is
Income minus Expenses, so it can be negative. Waterfall charts show spending as
a negative contribution to Savings.

Model a refund through balance accounts. For example, paying a CHF 1,890
refundable deposit credits the bank and debits a deposit receivable. Returning
the item debits the bank and credits the receivable. Both transactions balance,
even across reporting periods. Neither affects Income, Expenses or Savings. When
only the bank is included in Cash Flow, the payment is an outflow and the refund
is an inflow. Use the same rule for seed data, tests and stories.

## Calendar ranges

Parse both inclusive dates with Temporal and retain the selected unit. Resolve
the book start and the UTC report cutoff before loading data. Queries use the
day after the final included date as the exclusive upper bound. Direct
Transactions and ledger filters can include future bookings. Dashboard links
carry exact dates. The cache key includes the request and effective bounds.

Custom ranges use the existing long-period readers. Their coverage includes the
unit, exact pin, years touched and count of whole months. A partial edge
disables the corresponding average. History pages cover at most 20 months or
years, use an exclusive cursor and validate the revision and every point against
the selected interval. The two clipped edge points use exact dates.

Summary and category requests resolve a single comparison against the report and
book start with `comparisonCalendar`. Previous Period shifts by the number of
calendar units. Same Period Last Year shifts by one year. A manual selection
encodes a complete span of the same unit and count. For manual and last-year
comparisons, reject starts before book opening or on or after the report start.
Overlap is allowed. Lifetime reports have no comparison window.

History accepts `comparisonMode` for last year or a manual range only with a
pinned `comparisonPeriod` and a page size of one. Single months and years use
cutoff snapshots for elapsed dates. Custom ranges encode the exact last day in
the period key. Both readers retain the existing long price read checkpoints.
Changing the display unit reuses the source totals.

## Dashboard History breakdowns

The embedded calendar reader can request `breakdown: true` for Income or
Expenses with a root or group scope. Each point returns its active immediate
children with scope identity, exact decimal amount and any valuation issue.
Aggregate each priced contribution once under the requested parent. Include
unpriced activity so the reader can distinguish missing prices from inactivity.
The optional projection has a separate metrics cache key per metric and parent.
Total and standalone requests omit it.

Read the same bounded pages as the timeline. Rank only after the selected window
is complete, using exact sums with stable IDs for ties. Combine Other before
rounding. The period total remains authoritative. A category discovered in an
older window can have no activity in the report batch. Keep the selected path
tied to the verified snapshot and check the scope echoed by each page, including
empty periods. Discard obsolete responses on a change of scope.

## Dashboard History timeline

The report batch owns the figures and scope options. Keep matched comparison
windows separate. Seed the chart cache from actuals only when the calendar key
and coverage match. The navigator spans book opening through yesterday UTC,
including dates after historical reports. It needs no miniature series.

Read missing contiguous runs in the requested interval, newest first. Ordinary
month pages use up to 24 points and an exclusive `before` cursor. Use
`annualReport`, the overview revision and an inclusive `all-time` date pin for
calendar years, months before year 1000 and exact clipped contributions. Limit
pinned pages to 20 units. Calendar years replace the previous use of
`contextYearOffset` for matched yearly windows in the chart.

Coalesce navigator events, abort superseded requests and reuse verified runs
within the same book, locale, report, grouping, metric and scope. Validate
coverage, scope, currency, revision, user, UTC day and price publication. Keep
the last verified window while loading. Retry missing pages or offer Reload
Dashboard on conflict. A long monthly **All** selection can need many pages.
Users can cancel without losing verified data.

For monthly cumulative values in a year-based report, reuse complete earlier
report years and read missing months from the start of the first visible report
year. Clip contributions to the report without changing calendar bars.

## Fixed multi-year reports

The Period picker sends a moving preset such as `last-5-years` or a pinned value
such as `5y-2025`. Resolve complete calendar years against the UTC day and book
start. Return the requested span alongside actual dates, year and month counts,
and sparse valuation issues. All readers include the last day of the closing
year and exclude the next January 1. Pin the resolved end year for ledger,
gain/loss and Flow of Funds detail requests.

**Show As** uses the original overview in the browser. It changes neither loader
inputs nor cache keys. Fixed spans load [annual History](#annual-history)
independently of report comparisons and scope or detail reads. They skip
trailing monthly averages and initially omit monthly History. Switching units
keeps the same overview, annual points and drill targets.

## Rolling History

For the optional rolling line, request the prefix before the first complete
visible unit, up to 11 months or 4 years. Skip partial calendar units.

Use the same scoped reader as the timeline. Pin yearly prefixes and monthly
prefixes reaching before year 1000, even if the visible dates start later.
Request per-metric pricing for monthly points, including rolling prefixes, and
for all comparison windows. Annual batches already include this information.
Validate dates, scope selection, currency, revision and snapshot identity. A
selected scope may have no earlier activity. Keep the report's original scope
options. On a failed prefix request keep the actuals and any averages with
enough data, and offer Retry.

Validate scoped actuals, comparisons and rolling points against the original
book data's revision, user, UTC day and price publication. If the server reports
a revision conflict or a snapshot differs, hide the affected data, keep verified
actuals visible and offer Reload Dashboard.

## Annual History

The
[Period card](../../src/routes/$accountBookId/dashboard/-history/annual-history.ts)
sends `annualReport: true` and the overview revision on yearly History requests.
The exclusive `before` cursor is the year after the cutoff. Fixed spans request
the actual year count in one page. [Lifetime reports](#lifetime-reports) can
span multiple pages. Totals and scope options include offsetting and unpriced
activity. Scoped requests use the same window.

Annual metrics have a separate cache key because standalone History uses
different scope rules. Incomplete points stay out of the cache. The `incomplete`
flags describe the whole point, while `valuation` identifies partial or
unavailable figures for the selected scope. Show a warning for a priced subtotal
and a gap for a missing valuation. An inactive year remains zero.

Use the selected scope's overview total or closing balance across **Show As**
changes. Reuse the report comparison window for a book total. Request the same
window for a selected scope, including a scope with no prior activity. Keep
lifetime charts independent of comparison requests.

## Lifetime reports

Resolve the two lifetime presets from the book start and one UTC day. Keep the
overview as a single calculation, including the initial holdings, FIFO lots,
pending transfer clearing and posted legs. The lifetime pin records the kind and
both inclusive bounds. Validate both dates and use the exclusive next day in
queries. A zero-length lifetime overview preserves the picker metadata and book
revision without converting opening or closing balances. This lets a new book
show its empty state even when quotes are unavailable. See
[report links](../routing.md#search-parameters).

Annual report requests send the pin as `lifetimePeriod` alongside the overview
revision. Bound the yearly cursor to the year after the pinned end, including
when that end is in the current year. Clip partial years with exact date pins
before reading base data and annual metrics. Keep years padded to four digits in
pins, cursors and points. For the supported years 0100–0999, use exact lifetime
pins even for full years because standalone Year links start at 1000. Later full
years reuse ordinary annual report entries. Return actual start and end dates
for every lifetime point.

The Period card follows `nextBefore` in pages of up to 20 years, below the
100-year endpoint limit to bound quote checkpoint size. Merge scope options
across all pages before checking scope membership. Validate the revision,
currency, selected scopes, dates, cursor and calendar identity before showing
any series. Retry a failed load from the beginning. Offer Reload Dashboard for a
mismatch. Standalone History keeps its own pagination and comparison rules.

## Monthly averages on Year and 12 Months

Keep the resolved dates and exclusive upper bound. Check whole months against
the later of the calendar start and book start. For two or more whole months,
collect the same per-scope conversion evidence and opening and closing posting
counts as fixed spans. Use the versioned `:report:3` cache suffix for Year and
rolling report inputs to avoid reusing older entries without counts. Month and
scalar History retain their existing inputs.

The browser divides each authoritative flow independently. Changing units does
not reload the overview. History figures keep the report total or closing
balance in either grouping. The chart loads calendar months or years for the
visible dates independently of Monthly Average. Comparisons use separate
requests.

## Period Module Organization

Period implementation modules are grouped by concern under `src/server/period/`:

- `base-data/`: database-derived period inputs, loaders, queries, and types
- `cache/` owns period-specific keys, the base-data cache and the History
  metrics cache. [Book cache infrastructure](caching.md#period-caches) supplies
  revision reads, the deployment namespace and post-commit cleanup.
- `holdings/`: period adapters for real/synthetic holdings, batching, report
  contributions, and execution-residual attribution; reusable FIFO belongs to
  the independent `src/server/holdings/` domain
- `flow-of-funds/`: cash transfer decomposition, allocation, fund reconciliation
  and transaction attribution
- `history/`: History loading, point metrics, scopes, and opening-balance points
- `reconciliation/`: gain/loss reconciliation and event-level explain data
- `breakdown/`: gain/loss breakdowns and contribution attribution
- `overview/`: Period overview loading, aggregation, responses, equity bookings,
  and cash flow
- `transfer-clearing/`: virtual transfer-clearing buckets, hierarchy, and
  gain/loss
- `net-worth/`: end-of-period and opening-balance net-worth loading

Within History, the server-function entry keeps authorization, request-local
read-budget initialization, revision validation, and response delivery. Batch
loading owns opening balances and the bounded point scheduler; response assembly
owns scope merging, scope selection, and numeric boundary mapping. Public
response types and existing facade exports remain stable. Point-metric loading
separately prepares base data, runs equity/valuation aggregation, and assembles
Decimal metrics and scopes. The shared valuation context, concurrency,
cacheability tracking, and rounding order are preserved across these boundaries.

Period owns selection, balance statistics, aggregation and the separate
Dashboard and History projections. Valuation owns reference conversion and rate
lookup keys. Shared Units owns the unit labels used in reconciliation and
Accounts. `period-calculation-context.ts` prepares the shared maps and virtual
hierarchy from preloaded base data, as described in the
[reporting data-loading boundary](#reporting-data-loading-boundary).
`period-helpers.ts` retains selection, year and rounding helpers. Dashboard and
History import breakdown operations directly from their owners.

- `breakdown/period-breakdown-state.ts`: group paths, accumulator types, and
  mutable hierarchy nodes shared by breakdown builders
- `breakdown/period-breakdown-buckets.ts` and `period-allocation-breakdown.ts`:
  bucket summaries and period-end allocation; `period-allocation-hierarchy.ts`
  builds the allocation grouping tree and formats its reporting metadata
- `breakdown/period-breakdown-hierarchy.ts` builds category hierarchies and
  tracks rounding discrepancies.

Reusable holding-event and eligibility helpers live in the independent holdings
domain and are imported directly from `holdings/events.ts`.

Extracted breakdown builders use the shared money rounding primitive directly;
they do not import back through `period-helpers.ts`. Breakdown and holding-event
helpers remain pure and consume prepared inputs; database reads stay in the
base-data loaders. Tests live alongside the modules they exercise; cross-concern
pipeline tests remain at the root. Use explicit imports between these modules.
Existing public facades in `src/server/` remain the entry points for routes and
keep their import paths stable.

## Period Overview Gain/Loss

Explicit Gain/Loss bookings record statement value adjustments for manually
valued accounts, such as managed or discretionary portfolios. Contributions and
withdrawals remain transfers; automatically valued holdings use calculated
holding results. See
[Explicit Gain/Loss for manually valued accounts](../ui/accounts-and-classification.md#explicit-gainloss-for-manually-valued-accounts)
for the workflow, adjustment formula, and booking signs.

The canonical period gain/loss semantics are shared between:

- `getPeriodOverview` (`src/server/period.ts`)
- history metrics loading
  (`src/server/period/history/period-history-point-metrics.server.ts`)

Both loaders reuse the shared period base-data cache and shared gain/loss
subflows while keeping their output work focused:

- period overview computes the full response payload
- history metrics compute only scalar series values

The engine keeps period gains/losses aligned with net-worth deltas by using a
single tracked-account flow:

- Tracked accounts include:
  - non-reference real holding accounts
  - non-reference virtual transfer-clearing holding accounts
- Both real transactions and synthetic transfer-clearing transactions flow
  through the same lot/FIFO pipeline in `src/server/holdings/engine.server.ts`
- Each transaction is decomposed by holding identity into maximum cross-account
  transfer quantities and residual executions, regardless of additional fee or
  other bookings. Transfers carry FIFO cost and acquisition order; residual
  quantities alone participate in execution pricing. At a split booking,
  transfer movement precedes its execution remainder. All calculation paths
  replay in booking-date/ID order. Real-account reconciliation loads sibling
  holdings and their period transactions to reconstruct the same transfer basis
  as summaries.
- Same-unit mixed-period holding transfers are treated as non-realizing carry
  adjustments, so in-period legs no longer create false realization when the
  opposite leg sits outside the selected period. Carry legs replay on their own
  booking dates, before any execution remainder of the same booking, so an
  intervening execution sees the updated FIFO position. Each carry group keeps
  its conversion completeness check and opening unit basis across dated batches.
- Explicit gain/loss remains separate from holdings realization:
  - `stats.explicitGainLoss` includes explicit equity G/L bookings only
  - `stats.realizedGainLoss` includes holdings realization and residual-only
    execution reconciliation
  - `stats.gainsLosses = explicit + realized + unrealized`

Execution-residual reconciliation for eligible multi-unit income/expense
transactions is isolated in
`src/server/period/holdings/period-execution-residuals.ts`:

- Candidate transactions are narrowed at query level to completed (no
  post-period legs) multi-unit transactions with at least one in-period booking
  and at least one income/expense leg, while excluding explicit/opening balance
  cases
- Residual realization uses the same transfer decomposition and is skipped
  unless all required conversions succeed and no residual in-period tracked
  holding booking exists. Fully transferred holding legs cannot suppress
  unrelated execution residuals or receive their attribution
- Residual breakdown attribution is weighted across non-reference legs by
  absolute converted amount

Transfer-clearing candidate loading now includes income/expense equity legs in
addition to asset/liability legs. This keeps net-worth timing aligned when
cross-period income/expense transactions remain partially posted at period end.

To keep `src/server/period.ts` as a stable facade, the larger gain/loss subflows
are split into dedicated modules under `src/server/period/`:

- `src/server/period/overview/period-equity-bookings.ts` handles paged equity
  booking conversion from preloaded period base data, equity aggregation, and
  explicit counterpart attribution
- `src/server/period/holdings/period-holding-gain-loss.server.ts` handles
  tracked holding lot/FIFO orchestration (real + transfer-clearing synthetic
  transactions) and residual realization integration

## Asset-Class Gain/Loss Reporting

Period overview and History share the contribution pipeline and support Account
Structure and `Asset Class → Subclass → Investment Group → Account` breakdowns.
Overview returns `accountBreakdownsByGrouping`, keyed by `accountStructure` and
`assetClass`, with `assetBreakdown`, `liabilityBreakdown`, and
`gainsLossesBreakdown` per lens. Both variants reuse one valuation pass. G/L
breakdowns carry aggregate realized, unrealized, and total amounts, computed
from exact contributions before rounding. Current account classification applies
to every period, including archived assets and liabilities. Unit and instrument
identity continue to control valuation and FIFO independently of classification.

Each class lists its ordered subclasses first, then investment groups for
accounts assigned directly to that class. Unclassified uses the same investment
grouping. Descendant accounts contribute to each ancestor total exactly once.
Stable class and investment-group IDs survive class rename and reparent
operations.

Investment groups use currency codes, cryptocurrency codes, or security symbols
across trade currencies. Accounts marked `TOTAL_PORTFOLIO_VALUE` group under
Total Value Accounts, keeping recorded performance and calculated FX together.
Account identity metadata determines grouping, so an adjustment booking's
currency cannot move an investment to a different unit. Synthetic accounts use
their clearing-bucket or unique contribution unit, otherwise Unknown Unit.

Calculated holdings G/L uses the owning account's classification. Recorded
Gain/Loss equity bookings use their resolved asset/liability counterpart.
Calculated and recorded amounts are combined once per account, with their
provenance retained in account-node metadata. Reference-currency accounts have
no calculated FX contribution, but their recorded adjustments remain included.
Null classification is Unclassified, distinct from Other Assets.

Account Structure places real G/L accounts under their current nested groups.
Transfer Clearing retains its virtual hierarchy, including G/L contributors
whose closing clearing balance is zero. Contributions without an identifiable
financial account/group appear in a virtual Unattributed group. Offsetting
contributions remain visible even when a group's net G/L is zero.

History G/L options carry `grouping` metadata. Account Structure uses
`group:<id>` and `account:<id>`; Asset Class retains `asset-class:<class>` and
`gain-loss-account:<id>`, with `gain-loss-investment:<class>:<unit>`
intermediate scopes. Both leaves carry account metadata for reconciliation. The
grouping headings exist only in the client selector. Scopes are unioned across
periods; an absent contribution at a point evaluates to zero. History metrics
cache v19 includes both grouping lenses and investment scopes; base-data v14
includes tracking methods and the classification tree. Valuation cache versions
remain compatible.

Execution residual amounts retain their existing allocation weights. Only
contributing residual portions carry originating-account metadata; fully
transferred legs and skipped candidates cannot affect classification. Real
accounts use their own class; equity-origin residuals inherit a class only when
one originating financial account is identifiable. Transfer-clearing FIFO stays
pooled by unit. Its reporting class comes from a single identifiable originating
account; multiple or missing origins remain Unclassified with an explanation.
Legacy missing/multiple-counterpart amounts also remain visible there.

All aggregation uses Decimal before the existing two-decimal response rounding.
Independently rounded rows can differ from a rounded aggregate by a cent; no
synthetic balancing contribution is added. The underlying total G/L, balances,
net-worth reconciliation, and income/expense calculations are unchanged.

The breakdown's realised component continues to include recorded adjustments;
where displayed together it is labelled Realised / Recorded. A recorded manual
adjustment does not establish economic realisation. Aggregate
`stats.realizedGainLoss` still means calculated holdings/residual realisation,
with `stats.explicitGainLoss` separate. A broader realisation model is outside
this reporting change.

The account reconciliation page replays the shared contribution pipeline and
shows the combined total, calculated FIFO explanations, recorded adjustments,
and execution residual rows with transaction links. Reference-currency and
legacy unattributed accounts are supported. Recorded-adjustment links open the
complete transaction in Transactions for the reconciliation period. Its G/L
booking ensures inclusion even when the financial-account booking falls in a
different month or year. Calculated-event and execution-residual links retain
the real account's ledger and period, or Transactions for virtual accounts.

Base-data v14 includes account tracking methods alongside originating-account
IDs and recorded booking descriptions. History metrics v19 carries both grouping
lenses, investment scopes, and explicit account metadata; older hierarchy
payloads are not reused. Classification and tracking-method edits advance

`AccountBook.periodCacheRevision` transactionally, invalidating both cache
families for all periods. No changes to provider caches or FIFO keys are needed.

## Gain/Loss Reconciliation Explain Fields

`getPeriodGainLossReconciliation` now includes event-level explain data for
`realizedEvents`:

- `lotMatches[]`: consumed-lot attribution for each realised event
  (`acquisitionSortKey/date/source`, matched quantity, lot cost, execution
  price, per-lot delta, running event realised).
- `pricing`: pricing-source metadata (`directConversion`, `residualAdjusted`,
  `marketFallback`) plus market/residual/effective reference amounts.
- `rounding`: raw vs rounded event values used by the reconciliation UI
  explanation drawer.

## Period Warning Surface

When `skippedBookingsCount > 0`, the report page shows a partial-data warning
below the summary cards. This warning explicitly states strict
`totalReturn == netWorth delta` checks may be incomplete for the selected period
due to unavailable valuation data.

History points flag skipped flow and closing valuations separately. The same
warning identifies incomplete comparison data if a flow used in the selected
baseline or the prior closing balance skipped a valuation. The cards still show
changes using available values. An inactive period with complete valuations
counts as usual. Unused older closes and excluded opening flows do not trigger
the warning.

The report page also shows a net-worth reconciliation warning when
`endOfPeriodNetWorth` does not match `baselineNetWorth + totalReturn` at cent
precision. The baseline is the All Funds opening value from the same snapshot.
It values bookings strictly before the period and outstanding clearing balances
at the previous day’s rates. In the first month or year it uses the account book
start date as the cutoff, including opening bookings on the preceding day.
Dashboard, History and account gain/loss details use this same cutoff for
holding quantities and the preceding day's rates for their opening value. For
example, if a book starts on February 12, an idle USD 100 position valued at CHF
80 on February 11 and CHF 90 at month end contributes a CHF 10 gain and zero
movement. The selected calendar period stays unchanged.

## Flow of Funds

`getPeriodOverview` returns `flowOfFunds` for All Funds and Cash. The Dashboard
snapshot adds opening balances, opening transfer clearing, and transactions
whose cash postings span the entire period. History omits these extra reads. The
two scopes include archived balance accounts under their current grouping. All
computations use Decimal and the existing request-local exchange-rate map.

- All Funds follows the date of each income or expense booking. Its signed
  contributions are the negatives of the converted equity values. Sum positive
  and negative contributions separately so gross salary and withholding remain
  visible. Net Flow uses Savings, including its existing rounding order. Total
  Change uses Savings plus canonical Gains/Losses. Closing Balance is Net Worth.
  Per-account movement is the change in signed balance less that account's
  canonical valuation contribution, including FIFO, recorded gains and execution
  residuals. Retain virtual clearing and unattributed contributions. For each
  clearing unit, use the originating accounts at both opening and closing. Only
  a single known origin determines the asset class. Mixed or unknown origins
  remain Unclassified.
- Cash follows the dates of postings to accounts marked Include in Cash Flow.
  The Dashboard summary, Flow of Funds and History share
  `computePeriodCashFlow`. Opening transactions and recorded gain/loss
  adjustments contribute no cash flow. Decompose same-unit internal transfers
  before filtering by period. For an exchange, reserve external costs or
  receipts before matching the remaining quantities. Group fees by currency.
  When each currency has a unique matching cash posting, reserve its fees there
  and retain their individual categories for transaction details. If a separate
  cash posting pays the entire fee, only the other postings enter the exchange
  and transfer clearing. This works when several accounts fund an exchange and
  when both sides charge fees. For example, a CHF fee on a January withdrawal
  and a USD fee on a February deposit use their respective posting dates and
  rates. Split internal transfers by native quantity when each side uses one
  currency. If a quote needed for mixed-currency allocation is missing, flag
  partial data and keep the known fee on its settlement date. A withdrawal of
  102 with a fee of 2 and a later deposit of 100 contributes the fee on
  withdrawal. If a USD 2 fee is withheld from USD 110 of proceeds, the USD 108
  deposit settles the transfer and records the fee on receipt.
- Cash Sources & Uses allocates each external settlement across its signed
  converted counterparts. A salary of 1,000 with 200 withheld contributes 1,000
  in and 200 out. Multiple settlements share the counterpart amounts. Ambiguous
  allocations use proportional estimates, labelled in the card and transaction
  details.
- For a Cash counterpart that is a balance account with activity in both
  directions, both hierarchies include the exact signed movement as `netWeight`.
  The Sankey splits it by sign before summing each side up the tree. Zero nets
  have no link. Gross amounts remain available for the table and reconciliation.
  Categories keep separate weights for each direction.
- Sources & Uses returns both reporting hierarchies. The Asset Class view groups
  balance accounts by class and investment, including accounts under
  Unclassified. It keeps income and expense categories in their original
  hierarchy. In both scopes the Gains/Losses branch groups the same valuation
  contributions as Allocation. Changing grouping preserves the leaf amounts,
  weights and detail targets.
- Cash Allocation carries the opposite of the first internal posting in Transfer
  Clearing until settlement, including credit-first transfers. Revalue the
  opening quantities and dated postings at closing rates. Attribute execution
  differences to the settling account and changes in the value of outstanding
  quantities to clearing. Recorded adjustments follow the cash posting date. A
  missing posting rate leaves the native quantity change intact but makes the
  position's cost basis incomplete. Skip revaluation for that position and flag
  partial data. A separate posting used entirely to pay a priced fee has no
  remaining exchange quantity. Its account still revalues when a quote for
  another exchange leg is missing. Closing balances are read independently for
  reconciliation.
- For reports supporting averages, track availability separately for valuation,
  movement and change. Cash combines priced external settlements with the
  valuation of cash positions, including transfers in transit. A missing quote
  on one position does not erase another position’s priced gain. A measured zero
  still counts as priced activity. All Funds allocation uses the closing balance
  minus the opening balance whenever both are known. If either is missing, sum
  the priced movement and valuation separately from reconciliation. Aggregate
  these decimal amounts through both hierarchies before rounding.
- The card flags partial data, cent-level differences between gross flows and
  Net Flow, differences between account movements and Net Flow, and differences
  between the reported closing balance and opening balance plus Total Change. No
  balancing entry is added.

The Sankey calculates Increase or Decrease once from the unrounded root
contributions. Exclude counts only transaction flows. Gross adds positive and
negative account valuations on opposite sides. Net adds their signed sum once.
The focused Gains/Losses diagram balances those same gross contributions with
the net result in the opposite direction. For example, 1,200 in gains funds 900
in losses and a 300 Net Gain. Exact offsets need no balancing link. The focused
view compares its result with reported Gains/Losses independently. Links between
a group and its children subdivide the original amount and never enter the scope
total. Flow of Funds retains every nonzero contribution before display rounding.
For source and valuation leaves with fractional cents, the hierarchy supplies
unrounded decimal strings as weights. Link widths use these weights at every
level so two half-cent categories still contribute a cent even if their labels
both round to zero. The chart keeps the reported amounts in tooltips and flags
differences caused by independent rounding.

`getFundTransactions` accepts an optional direction for source details. Filter
by the sign of each contribution before grouping by transaction, sorting and
paging. A salary payment and tax withholding in the same transaction appear on
opposite sides with different attributed amounts. The table and net account
links omit this filter so details explain the full movement. Valuation and
clearing requests keep their existing meaning and reject a direction.

The endpoint checks book access, uses the same contribution pipeline, and checks
both the current book revision and the resolved reporting dates before returning
a page of 50 transactions. This prevents a rolling period from changing the
results of a drill-down after midnight. IDs are unique within a page and ordered
by descending posting date then transaction ID. The overview response carries no
transaction list.

### Flow of Funds valuation

The overview reports sparse `flowValuation` issues by metric and scope. The
global skipped count also includes balance conversions, so it cannot determine a
flow's availability. Sources & Uses and Allocation can share row IDs. Keep
`sourceIssues` for each attributed direction and movement separate from
`allocationIssue`. An unpriced internal exchange after reserving fees affects
allocation alone. The net headline still uses Savings or Cash Flow if source
attribution fails.

Each row carries its own `valuationIssue` and `changeIssue`. When an unpriced
trade leaves a gain in the reconciliation movement, preserve reconciliation and
use `availableMovement` for the independently priced subtotal. Likewise,
`availableChange` supplies the priced change when it differs. Aggregate these
subtotals before rounding. Priced postings or adjustments that cancel still
count as valued activity. Idle zero balances provide no pricing evidence.

For tracked holdings, collect movements as FIFO applies postings. Trades use
effective execution amounts. Transfers carry signed lot cost, including the
portion closing opposite lots. Across a period boundary, use the basis removed
or added in the period. Recorded statement adjustments affect FIFO and valuation
only. A discarded exchange marks every affected holding. A priced lot match
still counts as realized activity if gains offset and an open lot lacks a
closing quote.

For a transfer pending at the cutoff, use the actual balance posting in closing
clearing. Replay the priced in-range leg on a private copy of opening lots in
chronological order with other postings of that unit. This prevents later
transfers from spending the same lots. If no lots can be carried, the market
fallback uses the overview's rate cache. With incomplete closing valuation, the
sender retains the available FIFO basis and clearing retains the posting's
converted amount. A missing posting quote affects both movements. Opening
balances already include pre-period legs.

## Reporting data-loading boundary

The Income and Expenses tables share one read-only snapshot in
`breakdown/breakdown-averages.server.ts`. Both use the same book settings,
revision, groups and paginated category bookings. Month reports load up to 12
complete months in one range. Year and rolling reports use `yearlyComparisons`
and require two or three fully covered prior periods. Each range has its own
query so year-to-date cutoffs exclude later bookings in each prior year. The
queries omit transaction descriptions and holdings. After the snapshot closes,
the server shares the rate cache across both sides and rounds totals at each
scope for each period before averaging, counting empty periods as zero. It
tracks skipped conversions separately for income and expenses. Charts match the
selected comparison by category or group ID, including after drill-down.

For year and rolling reports, Historical Average reuses the yearly breakdown
snapshot. The client verifies its ranges against the summary flow windows.
Single-period comparisons and monthly Historical Average use a separate
`getBreakdownComparisons` request with the same snapshot reader. The server
derives eligible windows from the selected report and book start using the
summary flow rules. For months, it reads the span once and excludes bookings in
gaps between partial windows before tracking activity or looking up rates. A
manual selection or relative shortcut uses one window. Historical averages
divide by all eligible windows, including quiet ones. Each window rounds each
scope independently. The client verifies the revision, currency, mode, report
range and individual window dates before showing either side. A failed category
comparison can be retried independently of History and Monthly Average. A
mismatched snapshot instead prompts the user to reload the report.

Period overview and History calculations consume complete database-derived
inputs from `PeriodBaseData`. The base-data loader selects the range and opening
balances. It passes its snapshot client to Holdings for paginated holding
transactions and to Accounts for equity bookings and counterpart resolution.
Execution-residual candidate transactions include all booking legs, including
legs before the selected period; candidate selection retains the income/expense,
completion-period, and explicit/opening-balance exclusions. Periods before the
account-book start contain no residual candidates.

Holding and execution-residual calculation helpers require preloaded inputs and
have no Prisma dependency or fallback queries. They keep valuation resolution
injected through callbacks. `preparePeriodCalculationContext` builds the common
real/virtual account hierarchy, balance maps, account names, and
transfer-clearing holding accounts without modifying cached data. Overview and
History retain their own response assembly, scheduling, and History
valuation-cacheability tracking.

Base-data v8 adds required `executionResidualTransactions` and does not reuse v7
entries. The existing Decimal/date codec, 24-hour TTL, 2 MiB size limit, and
database revision invalidation apply to these raw inputs. Converted residual
results remain outside the base-data cache. History metrics use a separately
versioned cache; v8 excludes results from before partial-transfer recognition
and retains the stable-valuation policy introduced in v7. No schema migration is
required. This boundary removes live database queries during calculations. Each
uncached period dataset is loaded in one read-only PostgreSQL `RepeatableRead`
transaction with a 30-second timeout. Account-book settings, cache revision,
account metadata, balances, all paginated booking/transaction queries, transfer
clearing, and explicit counterpart resolution use that same transaction client.
Transaction failures propagate rather than falling back to independent reads.
Calculations, valuation/provider requests, and Redis I/O run after the
transaction finishes.

Transaction candidate queries resolve income/expense, opening-balance, and
explicit gain/loss account IDs from metadata read in that same snapshot. Their
booking predicates filter these IDs directly instead of joining account
classification for each candidate. This avoids repeated whole-book scans when
PostgreSQL statistics predate a newly imported or seeded book, which can
otherwise exhaust the snapshot timeout during cold yearly History loading.
Opening-balance accounts remain excluded from period equity bookings.

The Dashboard payload includes a detail revision derived from the snapshot
revision and reporting dates. History uses the snapshot revision internally. A
base-cache miss is persisted only when the snapshot revision matches the lookup
revision. Derived History metrics also recheck the revision after calculation
and skip persistence if it changed or cannot be read. An overlapping mutation
can therefore return a coherent older snapshot without contaminating a newer
cache generation.

Gain/loss reconciliation loads the same `PeriodBaseData` snapshot once and uses
it for both contribution totals and real/virtual account explanation rows. Book
settings, resolved period bounds, account identities, opening holdings,
transactions, and transfer-clearing buckets all come from that snapshot. The
explanation builders do not query Prisma or reload transfer-clearing data during
valuation. A concurrent edit may leave the response on the older committed
snapshot, but cannot mix its totals with newer explanation inputs. Labels are
formatted for the requested locale from the snapshot's resolved period. For **12
Months**, the selected year and month identify the ending month. Calculations
cover the range once, starting on the later of the book start date and the first
day of the window. History requests only the months within that range.

Monthly History batches up to four adjacent points at a time. When all points in
that group miss the metrics cache, each contiguous run of base-data misses
shares a read-only snapshot. Adjacent groups without a shared read use one pool
of four workers so scattered misses can run concurrently. Yearly loads keep four
independent workers because each year can already span many transaction pages.
The batched loader checks its revision against the authorized History context
before resolving period bounds. PostgreSQL groups balance changes at the
inclusive UTC starts and computes exact cumulative sums, carrying prior balances
through empty periods. Each holding opens at the previous close. Single periods
keep their standalone queries.

Paged equity and transaction queries cover the contiguous range. Equity bookings
and cash legs belong to their own dates. Holding candidates require a holding
leg in the period and completion before its exclusive end. Execution residuals
belong to the completion period. All selected transactions retain every leg.
Base entries remain individually reusable by period overview.

[Transfer clearing](../../src/server/period/transfer-clearing/period-transfer-clearing-buckets.server.ts)
groups all bookings in the book by transaction ID. A transaction crosses a
cutoff if its first leg posts before the cutoff and its last leg posts on or
after it. This includes transfers spanning the entire window. The reader pages
through matching spans in transaction ID order, up to 1,000 at a time. For each
cutoff it selects the IDs that cross that cutoff and pages through their
eligible posted legs in booking ID order, excluding the cutoff itself. Both
steps use the same read-only, repeatable-read snapshot for every page.

History releases the transaction before valuation. Its endpoint checks the book
revision before returning a response, and the client loader rejects batches with
a different revision before merging them. If a shared snapshot detects a
revision conflict, each subscribing request returns HTTP 409 with the
`history_revision_changed` code. Concurrent edits stop loading with an explicit
retry action rather than publishing a mixed-revision History chart. Retry starts
the complete load again; it does not reuse incomplete batches.

## Balance-based Asset and Liability Reporting

Dashboard and History classify each balance account by its exact
reference-currency balance at the reporting date, before rounding or grouping.
Positive balances contribute to Assets; absolute values of negative balances
contribute to Liabilities. Zero balances contribute to neither. The stored
`BALANCE` type determines eligibility; equity accounts are excluded. Virtual
transfer-clearing accounts follow the same rule. Net worth remains Assets minus
Liabilities and is unchanged by this classification.

Allocation charts and tables support either the original account/group hierarchy
or hierarchical Asset Class → Subclass → Investment Group → Account grouping on
each side, even when a structural group's accounts have mixed signs.
Classification by balance sign precedes either grouping; total amounts use the
same exact balances. Unavailable valuations are omitted; both allocation views
report the same overall missing-balance count. Amounts on the liability side are
positive debt magnitudes. Existing allocation rounding and hidden-small-balance
discrepancy indicators remain applicable.

Allocation reuses G/L investment descriptors from account attribution: currency
and cryptocurrency codes, security symbols across trade currencies, and Total
Value Accounts for Total Value tracking. Investment IDs are
`allocation-investment:<classId>:<groupKey>`; class/account IDs stay stable.
Discrepancy metadata includes affected investment groups and class ancestors.
Dashboard Asset Class account leaves include optional `accountGroupPath`
metadata in root-to-parent order, resolved from the current financial account
hierarchy. Names and navigation IDs remain separate from these display paths.
Synthetic G/L entries retain their source labels.

History applies classification independently at every month/year endpoint and
its opening baseline. Assets and Liabilities expose aggregate totals only. Net
Worth supports account/group scopes using signed reference-currency balances,
including the opening baseline; group scopes sum all descendant accounts before
rounding. The complete real Balance Account hierarchy is loaded once per
request, including archived accounts, zero balances, and empty Balance Account
groups. Virtual transfer-clearing scopes are merged across period points.
Unavailable valuations remain omitted from amounts without removing real scope
options. History metrics v19 includes Net Worth scopes, both Gain/Loss grouping
lenses, and investment groups; base-data v14 includes tracking methods.
Valuation caches remain compatible.
