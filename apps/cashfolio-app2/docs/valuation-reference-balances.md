# Account List Valuation and Reference Balances

Scope: This document describes `apps/cashfolio-app2`. Unless noted otherwise,
paths are relative to that app directory.

Related docs:

- [Routing](routing.md)
- [Server functions](server-functions.md)
- [Testing (E2E)](testing.md)

## Overview

Asset Class is manually selected reporting metadata stored as a book-scoped
classification assignment. Its editable hierarchy is managed under Settings →
Classifications. Unclassified is the default for both existing and new accounts.
Classification does not select valuation providers or change balances, cash-flow
eligibility, FIFO, execution pricing, or realized/unrealized gain/loss
calculations. `Unit` and the existing
currency/cryptocurrency/symbol/trade-currency fields continue to determine
conversion and pricing. A currency-denominated equity portfolio can therefore
use the Equities asset class while retaining automatic FX conversion. Manual
balance adjustments remain ordinary Gain/Loss transactions.

**Include in Cash Flow** is a separate setting stored in
`Account.isCashAccount`. It selects currency balance accounts for cash-flow
reporting; transfers entirely between included accounts are excluded from cash
flow. Selecting the Cash & Cash Equivalents asset class does not enable this
setting, and changing cash-flow inclusion does not change the asset class. Child
accounts inherit cash-flow inclusion from their parent group.

Report offers Account Structure and Asset Class grouping for Assets,
Liabilities, and Gain/Loss. History offers the same two lenses within its
Gain/Loss View selector. Both use the current account structure/classification
for all periods, including archived accounts. Asset classes form an editable
tree, with Unclassified for accounts without a class. Changing classification
moves contributions between reporting classes without changing valuation,
balances, or total gains/losses. Calculated and recorded contributions are
combined per account, including reference-currency recorded adjustments; their
provenance remains available in reconciliation.

Allocation and G/L investment groups below asset class use
currency/cryptocurrency codes or security symbols, combining trade currencies
for the same symbol. Currency accounts marked
`trackingMethod = TOTAL_PORTFOLIO_VALUE` appear under Total Value Accounts
instead; their recorded and calculated FX returns stay together. Tracking method
is current reporting metadata, independent of valuation and FIFO identity, and
applies to all historical periods.

In Report's Asset Class view, account leaves include their current account-group
path for context. Tables display it beneath the account name; chart labels and
tooltips include the full path. Account groups do not add drill-down levels to
this view.

- The account list route (`$accountBookId/accounts/route.tsx`) renders `Balance`
  and `Balance (<referenceCurrency>)` columns.
- The shared feature in `src/components/account-management/` serves both
  Accounts and Settings Categories. Its `controller.ts` composes data
  loading/refresh, presentation, grid lifecycle, and management actions through
  focused model and grid hooks, an organizer API factory, guarded hierarchy
  callbacks, and view-prop assembly. `management/mutations.ts` owns mutation
  payloads and the injectable API used by its unit tests; `dialogs/state.ts`
  owns editor/confirmation state, with `dialogs/props.ts` binding it to
  submission and close callbacks.
- `grid/use-presentation.ts` derives hierarchy projections, group metadata,
  reference balances, gain/loss, and footer rows without server requests. Both
  the production controller and Storybook harness use this hook. Reference
  balance hydration is composed by `loading/reference-balances.ts`, with pure
  row projection helpers, a cancellable request hook, and a separate delayed
  loading hook. Scope/row refreshes reset overlays and start a new request, late
  responses cannot publish after cancellation, and the indicator retains its 100
  ms delay.
- `view.tsx` composes typed header/navigation, grid, and dialog components. The
  column hook assembles separate balance, metadata, and action definitions; live
  refs keep loading indicators and sibling checks current without rebuilding
  column definitions for each balance update.
- Bulk grid selection/reconciliation and assignment targets/submission have
  separate hooks. Opening an assignment freezes its account IDs; changing the
  selection does not change that target. Failed submissions retain the target
  and selection, while successful submissions clear them and invalidate data.
- The feature's `stories/` folder contains shared fixtures, interaction helpers,
  and a small harness backed by focused routing, modal, and assignment hooks.
  Stories are grouped by behavior and retain the `Routes/AccountsPageView` title
  and original story IDs. Presentation changes belong in the shared hook rather
  than being duplicated in the harness.

## Archived groups and totals

Accounts offers a **Group By** selector with **Account Structure** (the default)
and **Asset Class**. The grouping is preserved in the URL and when returning
from a ledger. Switching grouping reuses the current balance and gain/loss data.
Asset Class shows occupied classes and their ancestors, then a unit grouping
level beneath each assigned class. Unassigned accounts appear under
**Unclassified**, also grouped by unit. Unit identities are shared with Report:
currency codes, cryptocurrency codes, and security symbols (combining trade
currencies for the same symbol), with **Total Value Accounts** for total-value
tracking and **Unknown Unit** for missing identities. Unit groups appear even
for a single account and retain zero, negative, and unvalued accounts.
Subclasses precede directly assigned unit groups; units and accounts sort
alphabetically by default. The **Account Group** column replaces **Asset Class**
in this view and shows each account's original account-group hierarchy,
excluding its own name, with spaced `/` separators. Ungrouped accounts,
headings, and the total row have blank Account Group cells. Account Group has
its own text filter and full-path tooltip. Names remain single-line at the
standard row height, with name-only filtering and tooltips. Account Structure
retains the Asset Class column. Empty classes are omitted.

In Asset Class, units containing only archived accounts appear beneath one
collapsed **Archived** branch within their directly assigned class (or
**Unclassified**), with accounts directly beneath each unit. Units containing
active accounts retain a collapsed **Archived** branch for their archived
accounts. These branches disregard the original account-group hierarchy. Class
and unit totals include all descendant accounts exactly once, including archived
and collapsed items; the overall totals match Account Structure. Each view
aggregates reference balances and gain/loss in decimal precision through all
ancestors, converting to numbers only for final display values. Each view
remembers expansion independently for the session. New unit groups start
collapsed. Switching grouping clears account selection. Class and unit headings
support descendant account selection for bulk assignments but have no
account-group mutation actions. Account actions retain their existing
eligibility rules; sibling reordering is available only in Account Structure.
**Manage Asset Classes** opens Settings → Classifications. Grouping changes only
presentation, never stored account groups or valuation calculations.

In Account Structure, active and archived real accounts/groups appear together.
Directly archived children of an active group, or archived roots, appear beneath
a virtual **Archived** group. Archived real groups retain their complete
original subtrees; no further virtual wrappers are inserted inside them. Empty
virtual groups are omitted. Virtual groups start collapsed, remember expansion
per book in the session, remain last among siblings even during column sorting,
and have no mutation actions. A real group named Archived remains an ordinary
editable group.

Virtual name cells use a muted archive icon and label, with the tooltip
“Archived items grouped automatically. Included in totals.” on hover and
keyboard focus. Chevrons and monetary columns retain normal contrast.

The hierarchy projection changes display parents only. Real parent IDs remain
available for editors; virtual IDs never enter persisted relationships or editor
choices. Real rows retain their existing archive/unarchive constraints and
actions. Reordering uses the displayed real sibling set and excludes virtual
rows.

Group and footer balances and G/L include active and archived account leaves
exactly once, regardless of collapse or filtering in the grid. Virtual groups
use the same descendant aggregation and completeness rules as real groups.
Accounts retains balance/G/L columns. Legacy asset/liability and archive links
redirect to `tab=BALANCE&mode=active`. Both sides contribute once to the signed
footer total, and groups may contain accounts with either balance sign.

In both groupings, the Name column flags archived balance accounts whose balance
in their own unit is nonzero through today (UTC). Opening entries contribute to
the current balance. Future bookings count from their booking date. Display
rounding and missing conversion rates do not affect the warning. The archive
action still checks bookings across all dates.

For example, an archived account with a CHF 50 opening entry and a CHF −50
payment scheduled for tomorrow shows a warning today. When the payment brings
the current balance to zero tomorrow, the warning clears on refresh even though
the opening balance was nonzero.

Collapsed groups show the number of affected accounts matching the current
filters. Opposite balances count separately even if the group total is zero.
Expanding a group moves the warnings to its visible accounts and collapsed
subgroups. Income and expense categories never show balance warnings.

Income and expense categories remain unitless. Under Account Book Settings,
**Show Archived** defaults off and selects active-only tree data; enabling it
loads both states and uses the same virtual Archived hierarchy. Categories have
no balance/G/L columns or totals explanation. Legacy Income/Expense archive
links preserve the selected tab and enable archived visibility.

## Account List Loading Strategy

- Initial page load requests account tree data with
  `includeReferenceBalances: false` to avoid blocking first paint on external
  valuation lookups.
- The route then lazily hydrates `Balance (<referenceCurrency>)` in the
  background for non-equity tabs. Same-currency accounts keep the initial
  balance and its exact decimal text together until the next page refresh. This
  keeps filtering, display, tooltips and totals on the same value.
- A foreign account with an exact zero balance and a resolved reference balance
  of zero needs no conversion. It preserves the precision indicator on otherwise
  unconverted group and footer totals. Missing or converted amounts still
  prevent an exact tooltip on the total.

## Valuation Providers and Caches

- Accounts assembles account and group balances. Valuation owns the conversion
  in `src/server/valuation/reference-balance.ts` and the request-local USD leg
  in `src/server/valuation/balance-rates.server.ts`.
- Canonical provider/cache internals (provider responsibilities, key formats,
  logging sanitization, and cache behavior) are documented in
  [Valuation caching](valuation-caching.md), especially:
  - `Caching Layers`
  - `Provider Semantics and Cache Impact`
  - `How The Three Caches Differ`

## Data Quality Guardrails

- Canonical guardrails for provider data quality (for example non-positive
  market prices and no-data/miss cooldown handling) are documented in
  [Valuation caching](valuation-caching.md), under:
  - `Provider Semantics and Cache Impact`
  - `Core Lookup Algorithm`

## Redis Backtracking Caches

Backtracking uses both fallback and miss-cooldown Redis cache families.

Canonical definitions, key formats, and a concise three-cache contrast are
documented in [Valuation caching](valuation-caching.md), under:

- `Redis Fallback Cache (Backtracking Shortcut)`
- `Redis Miss-Attempt Cooldown Cache`
- `How The Three Caches Differ`

## Backtracking and Publish Window

Account-list reference-balance hydration uses the same valuation publish-window
and backtracking behavior as the shared valuation engine.

Canonical behavior is documented in [Valuation caching](valuation-caching.md),
under:

- `Historical Publish Window`
- `Core Lookup Algorithm`

## Reference-Balance Rules

- Ref-currency balances are populated for `Unit.CURRENCY`,
  `Unit.CRYPTOCURRENCY`, and `Unit.SECURITY` accounts.
- For `Unit.SECURITY`, account `Balance` is treated as quantity and converted as
  `quantity * securityPriceInTradeCurrency * tradeCurrencyToReferenceRate`.
- Group rows in `Balance (<referenceCurrency>)` show aggregated sums of
  descendant accounts across all units with available ref-currency balances
  (including `Unit.SECURITY`).
- If any descendant account has an unavailable (`null`) reference-currency
  balance, the group row remains blank to avoid displaying a partial aggregate.

## Runtime Environment

Required runtime env vars:

- `CURRENCYLAYER_API_KEY`
- `COINLAYER_API_KEY`
- `MARKETSTACK_API_KEY`
- `REDIS_URL` - must point to a Redis deployment with RedisTimeSeries module
  support (for example, Redis Stack)

`REDIS_URL` should point to the shared staging Redis (with RedisTimeSeries
support) when preview and staging should share valuation cache entries.

Dynamic PR preview deployment (`.github/workflows/build.yml`) sets:

- `CURRENCYLAYER_API_KEY` from `secrets.CURRENCYLAYER_API_KEY`
- `COINLAYER_API_KEY` from `secrets.COINLAYER_API_KEY`
- `MARKETSTACK_API_KEY` from `secrets.MARKETSTACK_API_KEY`
- `REDIS_URL` from `secrets.STAGING_REDIS_URL` (shared staging Redis)

## Accumulated Holding Gain/Loss

Account-list native and reference-currency balances retain their signed booking
values for both assets and liabilities: positive means owned, negative means
owed. Group and footer balances sum these signed amounts; missing-conversion
rules remain unchanged. This presentation does not alter Report/History
classification, net worth, or the gain/loss calculations below.

The unified Accounts list displays Total, Realised, and Unrealised under
`G/L Since Start (<referenceCurrency>)`. These figures replay holdings from the
account-book start through today, using the existing opening valuation on the
day before book start as the basis for opening holdings. They include calculated
holding price/FX gains and losses plus recorded Gain/Loss adjustments attributed
to the financial account using the Report/History rules. Realised includes
recorded adjustments for reporting; this does not establish economic
realisation. Income such as dividends and interest remains excluded. Securities
traded in the reference currency are eligible; reference-currency balance
accounts are eligible when they have recorded adjustments in the calculation
range, including adjustments that net to zero.

The ledger decides whether to show G/L Since Start from the account metadata and
the book's actual reference currency before rendering or requesting G/L data.
Only balance accounts are eligible. Reference-currency accounts require recorded
adjustments between book start and the as-of date; the loader checks this
without running FIFO or looking up valuations. Ledger data always includes the
book's reference currency, independently of whether booking values need
conversion for reference-currency columns.

Recorded adjustments use the Gain/Loss equity booking date for inclusion and
conversion, independently of the counterpart booking date. Tracking Method does
not restrict inclusion. Missing conversion makes Realised and Total unavailable
with a diagnostic while retaining the calculated Unrealised result. Legacy
missing/ambiguous counterparts retain Report/History attribution and are not
assigned arbitrarily to real accounts. Recorded totals and account eligibility
are retained in the historical basis cache; adjustment detail rows are loaded
only for the requested calculation drawer.

The G/L column-group header contains its title and an info button. The button
opens calculation details with locale-formatted, labelled start and as-of dates
and the explanation of active/archived totals and incomplete data. Calculation
dates appear only in the popover, so the lazy summary request does not change
the header height or move account rows. Details remain accessible while loading,
with “Loading calculation dates…” before dates arrive and “Dates unavailable”
after failure. Failures retain the page's error message and retry action. An
open details popover updates in place when loading completes, retaining keyboard
focus.

The shared FIFO/execution-pricing engine in `src/server/holdings/` supports
chronological range replay. Its engine, transaction-classification, eligibility,
and explain-mapping entrypoints are shared by Accounts, ledgers, reporting,
History, and reconciliation. The domain has no dependency on period
orchestration. Period retains synthetic transfer-clearing construction,
batching, residual attribution, and report assembly; Accounts retains
basis/summary caching and diagnostic availability policy. See the
[holding engine boundary](server/holdings-and-gain-loss.md#holding-gainloss-engine).
Executions and transfers are ordered by booking date and booking ID. Each
transaction is decomposed into same-unit transfer quantities and remaining
executions. Opposite quantities in different Asset/Liability accounts are
matched by exact currency, cryptocurrency, or security symbol and trading
currency; fee, cash, income/expense, and explicit G/L bookings do not disqualify
a transfer. Matching maximizes the cross-account quantity and retains
source-to-destination routing, so an account that both sends and receives never
receives its own lots as its matched transfer. Matched quantities carry
acquisition costs between accounts. A split source booking transfers FIFO lots
before its execution remainder is consumed. Only residual quantities participate
in execution pricing and residual allocation. Fees retain their existing expense
treatment; this does not capitalize fees into transferred holdings. Source-first
multi-day transfers remove FIFO lots on each outgoing booking date and hold them
in a transfer-specific pool until receipt. Sales between those dates consume
only the source's remaining lots. On receipt, carried lots close any opposite
destination position using FIFO and each incoming lot's carried acquisition
cost. The destination records that realised G/L; any remainder keeps its
original cost and acquisition order. The calculation exposes one transfer-basis
event per receipt that closes lots, with per-match costs and no market-reference
amount. A fully closed position has no open lots and needs no closing valuation.
Same-date and receipt-before-withdrawal transfers retain their existing atomic
treatment. Calculation includes all real holding accounts, including archived
accounts and both account types; filtering to the selected tab happens
afterwards. The Accounts hierarchy and its totals include active and archived
accounts. Virtual transfer clearing is not included in real-account totals.
Group and footer amounts sum account leaves using Decimal arithmetic before
conversion to display numbers. Zero-balance and archived accounts retain
realised gains.

Private calculation stages separate pricing, replay, diagnostic propagation,
closing-rate preparation, and detail collection. Their extraction retains the
same conversion scheduling, basis publication timing, private-copy revaluation,
and rounded versus exact explain output.

The Accounts list caches one book-wide summary dataset in Redis before filtering
by account type. Warm hits skip transaction loading, valuation lookups, and FIFO
replay. Ledger summaries and calculation drawers continue calculating
independently. This improves repeat loads; a cold cache still requires the
complete historical replay.

The cache uses the existing deployment namespace and database-owned
`AccountBook.periodCacheRevision`, plus the resolved UTC as-of day and latest
fetchable valuation day. Edits that advance the revision invalidate summaries
across processes; UTC rollover and the daily provider publication cutoff select
new keys. Entries expire after 24 hours and are limited to 512 KiB. Monetary
values use the shared exact Decimal codec. Book/user deletion and restore
cleanup include this cache family across all versions and environments.

Persistence follows History's valuation-source policy: every dependency must
come from identity conversion or a stable Redis TimeSeries hit covering the
requested day or publication-window cutoff. An older TimeSeries quote reached
after unsuccessful newer probes is a temporary fallback and does not qualify.
Provider, temporary fallback, and missing valuations are returned for the
request but not persisted. G/L cache v4 includes archived group metadata and
ignores earlier summary generations; the underlying valuation caches are
preserved. The snapshot revision must match the lookup revision and a final
committed-revision read, and the publication cutoff must remain unchanged during
calculation. Overlapping loads share an in-process promise scoped to the
complete cache key. Unavailable Redis or revision reads, malformed/oversized
cache entries, and Redis command failures fall back to the uncached calculation.
As with the other period caches, Redis requires `PERIOD_BASE_CACHE_ENV`.

G/L hydrates independently of the account tree and reference balances. A failed
request exposes a retry action. A missing closing price leaves reliable Realised
G/L available while Unrealised and Total remain unavailable; the drawer still
shows open-lot quantities and acquisition costs. Missing opening or execution
basis, including partially posted holding transactions, withholds accumulated
G/L and propagates through dependent transfers. Group/footer components remain
unavailable if any eligible descendant lacks that component.

An individual holding ledger displays the same three values since book start,
using the selected month/year end capped at today (today when unfiltered).
`View Calculation` loads a drawer with separately listed recorded adjustments,
transaction links, realised execution pricing, FIFO matches, unrealised open
lots, and completeness diagnostics. Summary and drawer use the same range
calculation. Report and History retain their existing period meaning;
accumulated realised/unrealised values are not sums of period splits. Opening an
event in the ledger closes the calculation drawer before navigating to the
transaction and clearing the ledger's period filter.

### Money-Weighted Return

Accounts and eligible ledgers show one money-weighted Return independently of
G/L loading, with an Annualized/Cumulative selector defaulting to Annualized.
Accounts uses book start through today; ledger month/year selections cap the
as-of date at today. Amounts and capital movements use the book's reference
currency. Individual eligibility follows G/L, including recorded adjustments
that net to zero. Group and footer returns include all descendant balance
accounts, including idle reference-currency cash and archived accounts. Both
grouping modes calculate returns from their combined capital; percentages are
never summed or averaged. Filtering and collapsing rows do not affect totals.

Returns measure price/FX performance and recorded G/L adjustments, excluding
dividends, interest, and separately booked fees. Excluded income and expenses
are neutralized as capital movements. Execution consideration reuses holding
execution pricing. In-kind transfers use market value, while FIFO G/L continues
carrying acquisition costs. Consequently, an account's ownership-period return
need not reconcile to its accumulated FIFO G/L amount. Internal movements cancel
within a scope; same-unit holdings remain invested in transit between posting
dates, and internal execution settlement uses reference-currency consideration.
Recorded G/L changes count once on the equity booking date, with a settlement
bridge when the counterpart posts on another day. Ambiguous legacy adjustments
and partially posted executions produce diagnostics instead of guessed returns.
Total value accounts use their recorded balances without interpolated
valuations.

Opening holdings use the valuation on the day before book start. Return uses the
money-weighted method: it reflects how the user's money performed, accounting
for the amounts and dates invested or withdrawn. It is not a comprehensive total
investment return because dividends, interest, and separately booked fees remain
excluded.

Execution normalization retains complete transaction peers. A payment before
book start for a holding received afterwards still needs its dated conversion in
the historical plan. These pre-start dependencies do not extend the reporting
range or add pre-start capital movements to the calculation tables. The planner
records conversions consumed by normalization and valuations, avoiding provider
probes for unused transfer dates.

The calculation solves dated investor cash flows and terminal value with Decimal
arithmetic, using actual days/365. Contributions and opening capital use
day-start boundaries; withdrawals and terminal value use the following day
boundary. The solver evaluates integer-day cash-flow polynomials using Decimal
Horner arithmetic. Adaptive bracketing and safeguarded Decimal secant/bisection
avoid global root-bound construction when a fast path certifies global
uniqueness using discounted cumulative cash flows outside the candidate bracket
and a derivative bound inside it. Uncertified cases use derivative isolation,
including tangent and close roots; multiple roots are rejected. Budget checks
cover bound construction and isolation. A deterministic solver work limit makes
Return unavailable with a diagnostic; request-wide cancellation/resource errors
still propagate. Cumulative Return uses the effective investment span, starting
at book start for opening holdings or first funding otherwise, and ending at the
as-of date for open capital or final withdrawal for closed accounts. Empty gaps
between investment episodes remain in the span. Calculation details show these
dates, dated capital movements and transaction references,
opening/intermediate/closing valuation snapshots, and explicitly labeled
cumulative/annualized values. Annualized figures require at least 365 inclusive
effective investment days; shorter spans show an explanatory dash and retain
their cumulative figures. This implements the
[dated cash-flow formulation](https://help.portfolio-performance.info/en/concepts/performance/money-weighted/).

Negative invested value, unfunded performance, missing valuations, and undefined
or ambiguous money-weighted returns show a dash with a reason. Missing
intermediate prices do not withhold Return when its required inputs are
sufficient. Event-boundary valuations still determine effective dates, closure,
and negative invested value; removing linked-factor calculations does not remove
those checks. Complete losses remain −100%. Summary/planning calls do not
construct detail records; detail calls reuse the same memoized valuations and
preserve missing snapshots.

Return summaries use version 6 of the revision-scoped cache, including grouping,
account state, UTC as-of day, and publication cutoff. Stable complete results
last 24 hours. Temporary complete results expire by the earliest dependency or
15-minute work lifetime; reads do not renew them. Missing prices are never a
successful long-lived summary cache entry. Book-deletion/restore cleanup and
committed-revision checks follow the G/L policy.

Summaries, ledgers, and details share a resumable pipeline with a coherent
cached transaction basis, account transaction indexes, immutable plans, raw
historical series, and separately cached canonical membership results. Duplicate
displayed memberships calculate once. Historical requests share underlying FX
series, fetch supported provider ranges with bounded pagination, and fall back
to grouped single-day requests only for unsupported subscription features.
Verified coverage proves gaps; weekdays never prove market closure. Existing
publication and 30-day backtracking/older-cached-quote fallback rules remain in
force.

Accounts publishes completed rows progressively while other rows continue with
shared dotted loaders. A sequence/context guards stale responses; scope or
revision changes clear progress immediately. A retry preserves completed rows in
the same context. Null/inapplicable completed cells explicitly leave loading.
The small work envelope is user/revision/date/publication-bound and expires
after 15 minutes; leases and a bounded local fallback support reloads and
concurrent tabs without duplicate advancement. See
[account return requests](server-functions.md#account-returns) for limits.
Return failures have their own retry action and do not hide balances or G/L.

### Historical basis reuse

Accounts-list and ledger summaries share a Redis cache of complete historical
cost bases: realised G/L and remaining FIFO lots. Closing prices are resolved
separately, so a missing/temporary closing valuation or a new day does not
require historical replay when the effective bookings are unchanged. The
existing final-summary cache remains above this layer for Accounts-list hits.
Calculation drawers retain independent full replay and the same financial
semantics.

Basis cache v4 includes archived group metadata and recorded G/L totals, and
ignores earlier cost bases. Keys use the book revision and latest effective
booking date. Changes to bookings/settings or future bookings becoming effective
force a rebuild. Only complete bases from stable historical valuation sources
persist; recent non-identity execution prices cannot persist until their
valuation dates pass the publication cutoff. Cache failures fall back to full
calculation. See
[Accumulated G/L historical basis cache](server/holdings-and-gain-loss.md#accumulated-gl-historical-basis-cache)
for limits, snapshot validation, and cleanup behavior.

### Concurrent account G/L valuation

Accumulated account G/L overlaps independent valuation lookups with a limit of
four high-level lookups per calculation. Rate/date Promise memoization runs
before scheduling, so repeated rates share a lookup without occupying extra
slots. Opening balances, historical execution pricing, on-demand transfer
fallbacks, and closing valuations use the same request-local limit.

After opening holdings are initialized, required historical conversions are
prefetched before ordered execution pricing and FIFO replay. Transfers carrying
cost basis need no market prices; replay-dependent transfer fallbacks remain on
demand. All historical dependencies finish before a basis can be cached. Closing
prices for open positions are then prefetched separately, including on
basis-cache hits; closed and skipped holdings require no closing lookup.
Callbacks, diagnostics, and lot replay retain their order. Report and History
retain their existing lookup behavior.
