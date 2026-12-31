# Multi-year periods and averages on the Period page

People should be able to see what a typical month or year costs across their
whole category hierarchy. Choose the dates once, then switch **Show As** without
changing which bookings count.

| Expenses / Food / Groceries | Total   | Annual Average | Monthly Average |
| --------------------------- | ------- | -------------- | --------------- |
| January 2021–December 2025  | €36,000 | €7,200         | €600            |

## In scope

- Release **3 Years**, **5 Years** and **10 Years** together once all three pass
  the performance checks.
- Follow with **All Time** for lifetime totals and **All Complete Years** for
  averages across every full calendar year in the book.
- Show totals or averages across the report. Count every covered month or year,
  including those with no activity.
- When a book has fewer complete years than requested, use all available
  complete years within the preset. Show the actual dates and year count.
- Keep closing balances, rates, transaction amounts and reconciliations
  meaningful. Let people trace an average back to the total and its bookings.
- Show actual years and a reference line for flows in the page's History card.
  Keep the existing trailing average distinct.

## Approved plan

**First release.** Packages 1–5 deliver all three fixed presets with Total,
Annual Average and Monthly Average across the hierarchy, links to actual
bookings and annual History. Package 6 adds monthly averages to Year and 12
Months. Package 7 adds both lifetime ranges. These follow-ups can ship
independently.

Open **5 Years** in July 2026. The heading reads **2021–2025** and **Show As**
defaults to **Annual Average**. Switch to **Monthly Average** and expand
**Expenses / Food / Groceries**. The row shows €600 per month. Its detail reads
“€36,000 over 60 months”. Switch to **Total** to inspect the whole tree in euros
without losing the current branch. No further report load is needed.

A single €1,200 repair in those five years contributes €240 per year or €20 per
month, even if the category first appeared in 2025. Its annual History shows
four zeroes and €1,200, with a €240 reference line in every display mode.

For Savings Rate, take two years with €10,000 and €30,000 of income. Saving
€1,000 in the first and €9,000 in the second gives €10,000 / €40,000 = 25%.
Giving the two yearly rates equal weight would show 20%.

### Dates and defaults

Use the book's start date and UTC calendar boundaries. For fixed spans, end on
December 31 of the last completed year. Let the arrows move the end by one year
and the picker select an earlier end year. Never include future bookings. Keep
the existing **Last Month** landing page.

| Selection          | Coverage                                              | Default and other choices                                                |
| ------------------ | ----------------------------------------------------- | ------------------------------------------------------------------------ |
| Month              | Existing month or month to date                       | Total only                                                               |
| Year and 12 Months | Existing dates and cutoffs                            | Total. Offer Monthly Average for at least two whole months only.         |
| 3, 5 or 10 Years   | Up to the requested number of complete calendar years | Annual Average with at least two years. Offer Total and Monthly Average. |
| All Complete Years | Every complete calendar year since the book opened    | Annual Average with at least two years. Offer Total and Monthly Average. |
| All Time           | Book start through yesterday in UTC                   | Total. Offer averages only when the full range covers whole units.       |

**Use the available complete years.** For a book opened July 15, 2023, selecting
**5 Years** in July 2026 covers January 2024 through December 2025. Show “2 of 5
years available”. Divide the total by 2 for Annual Average or 24 for Monthly
Average. Exclude the partial opening year from both the total and the count.

**Defaults for new books.** With one complete year, the fixed presets and All
Complete Years default to Total and offer Monthly Average. With none, disable
those choices and show “No complete years yet” on a direct link. Keep All Time
and shorter periods available.

**Partial periods.** Changing Show As never changes dates. Offer Monthly Average
when the effective range starts on day one, ends at month end and covers at
least two complete months. Offer Annual Average for at least two whole calendar
years with no partial years. Explain unavailable choices. Never prorate a
partial month or silently drop its bookings.

**Two ways to view the book's history.** For a book opened July 15, 2012 and
viewed July 15, 2026, both choices extend beyond the longest fixed preset.

| Selection          | Included dates                    | Show As                                                                |
| ------------------ | --------------------------------- | ---------------------------------------------------------------------- |
| All Time           | July 15, 2012–July 14, 2026       | Total, including both partial years                                    |
| All Complete Years | January 1, 2013–December 31, 2025 | Total, Annual Average over 13 years or Monthly Average over 156 months |

Switching between these ranges changes the closing date. Show it beside each
balance so the user can see why Net Worth can change. If a book opened on
January 1, include that opening year once it ends.

**State.** Follow the
[report navigation conventions](routing.md#search-parameters). Keep only
`period` in the URL. Remember an explicit Show As choice per book and range type
in the tab, like grouping. Restore it when eligible. A shared link in a fresh
tab opens with the range default. Label the actual dates, divisor and unit in
the heading, accessible names, table headers and chart tooltips. Use display
language for text and Regional Format for dates and amounts.

### What changes with Show As

| Surface                                                          | Rule                                                                                                                                                          |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Income, Expenses, Savings, Cash Flow, Gain/Loss and Total Return | Divide each signed period amount by the covered count. Apply to summary, contribution chart, breakdowns, both account groupings and Flow of Funds movements.  |
| Groups, leaves and pinned totals                                 | Divide each authoritative amount independently. Keep the same divisor through every drill level. Retain original shares, ranking, signs and rounding notices. |
| Savings Rate                                                     | Divide total savings by total income. Show **—** for zero income. Never average individual rates.                                                             |
| Assets, Liabilities, Net Worth and allocations                   | Keep balances at the closing date and show that date.                                                                                                         |
| Reconciliation and transaction detail                            | Label **Period Totals** with dates. Keep opening + movements + valuation = closing in actual amounts. Keep actual postings and gain/loss events.              |
| History on the Period page                                       | Show actual annual flows against the selected annual average. Show year-end balances without an average line.                                                 |

Keep **Total** one selection away and expose the underlying amount and count on
focus or tap. In Flow of Funds, separate the averaged movement headlines and
charts from the full reconciliation. Keep the net worth bridge and all its
components in totals. A drill into a transaction must never present a fraction
of a booking.

**Three different windows.** The [current report](routing.md) uses up to 12
complete months ending at or before the report cutoff for its independent Income
and Expenses comparison. Label it **Trailing Monthly Average** with its own
dates and count wherever retained. Keep the existing single-month markers. Omit
the trailing column and request on all new presets. For Year and 12 Months keep
it in Total mode and hide it in Monthly Average mode.

The selected average includes the displayed dates. **Compare With** uses earlier
dates. Suppress that control, its changes and its requests on new ranges and
while viewing averages. Restore the saved preference on supported totals. New
previous-period comparisons and changes to the standalone History page are out
of scope.

## Work packages

Packages 2 and 3 can proceed together. Keep new ranges out of the picker until
package 5. Run focused tests, typecheck, lint and formatting for each change.
Leave full coverage, database integration, E2E and the full Storybook suite to
CI under the
[verification policy](../../../CONTRIBUTING.md#verification-policy).

### 1. Resolve one range for every reader

**Dependencies.** None. Use one resolver for the three fixed spans.

Extend the [shared period model](../src/shared/reporting/period.ts),
[selector](../src/shared/reporting/period-selector-model.ts) and
[server resolver](../src/server/period/period-selection.ts). Use the fixed end
month in **12 Months** as a model for pinned end years. Add moving presets for
multi-year ranges. For example, `last-5-years` follows the calendar and
`5y-2025` pins the last year. Distinguish a span from a single year even when
the month is null. Validate supported lengths and end years on both sides.

Return the requested span separately from the resolved dates and counts so the
picker can explain a shorter range. Use shared Temporal helpers and the
[book start](../src/server/period/base-data/period-base-data-selections.ts),
even if the first booking comes later. Query up to the exclusive next day. Keep
opening balances before the first included day. Update cache validators, keys
and in-flight reuse for year rollover, changed book bounds and different spans
with the same end year. Show As never enters the data key.

**Acceptance and verification.** Extend period, search, overview selection and
cache tests. Check December 31 versus January 1 in two time zones, leap day, an
opening on January 1 versus January 2, no complete years, malformed and future
links, and preset versus pinned reloads. For 2021–2025 include the last day of
2025 and exclude January 1, 2026. For the July 2023 book, verify that both the
preset in July 2026 and `5y-2025` resolve to 2024–2025, even if 2024 had no
bookings. Existing links retain their dates. Time a full ten-year overview on a
busy book to catch read limits before UI work.

For a book covering all three presets in July 2026, verify these dates and
divisors in the resolver, detail links and History requests.

| Preset   | Covered years | Annual divisor and History points | Monthly divisor |
| -------- | ------------- | --------------------------------- | --------------- |
| 3 Years  | 2023–2025     | 3                                 | 36              |
| 5 Years  | 2021–2025     | 5                                 | 60              |
| 10 Years | 2016–2025     | 10                                | 120             |

#### Repeating the busy overview measurement

Use Node 26 and a local PostgreSQL maintenance database with permission to
create a disposable database. The fixture accepts the same
`MUTATION_TEST_ADMIN_DATABASE_URL` as the snapshot tests. From the app directory
run the following command.

```sh
PERIOD_OVERVIEW_BENCHMARK=1 pnpm test:mutations src/server/period/overview/multi-year-overview.integration.ts --reporter=verbose --silent=false
```

The
[opt-in fixture](../src/server/period/overview/multi-year-overview.integration.ts)
loads the synthetic household with transfers, holdings and multiple currencies.
It times two full `10y-2025` overview reads under the request budget and checks
their equity booking counts against PostgreSQL. It reports Prisma model
operations, serialization, cache entries, JSON response size and process peak
RSS. The cache is in memory and deterministic quotes require zero provider
requests. A repeat with zero entries is another cache miss. The
[package 5 matrix](multi-year-read-benchmarks.md#reproduce) extends this smoke
test to isolated Redis, provider attempt accounting and the other readers. For
package 7, repeat the matrix with the longer histories before release.

### 2. Derive display amounts from the overview

**Depends on 1.** Reuse the
[overview totals](../src/server/period/overview/period-overview-response.ts) and
[Money helpers](../src/shared/money.ts). Keep one authoritative overview. Build
a pure display model for the selected unit. Preserve the existing savings and
return calculation order, divide each canonical total with Decimal and round the
quotient once for display. Never reconstruct a parent from rounded child
averages or sum History points to derive the report.

Keep the full table hierarchy, including refunds and offsets hidden by chart
rules. Preserve missing conversion metadata. Zero activity contributes zero.
Activity with no usable conversion shows **—** for the affected figure. For
partial conversion use available amounts with a visible warning and the full
divisor. Keep unavailable Cash Flow distinct from zero.

**Acceptance and verification.** Add focused model and overview response tests
for the three examples, negative flows, zero income, missing rates and no cash
accounts. Two €1 children over three years display €0.33 each and their parent
€0.67. Verify the same result after changing grouping or drilling down.

#### Display model contract

Use [buildPeriodDisplay](../src/shared/reporting/period-display.ts) with the
overview and an optional `total`, `annualAverage` or `monthlyAverage` choice. It
selects eligible units from resolved coverage. For the History line, request
`annualAverage` explicitly and check that it is eligible. Read
`flow(metric, scope)` using the same scope IDs as History. The default scope is
`total`. A figure carries its signed total, divisor, display value and optional
conversion issue. Render a null value as **—** and mark `partial` figures with a
warning. Keep the full divisor even when some conversions failed. Savings Rate
uses total savings and income and inherits their conversion warnings.

Use `table` for signed Income and Expenses rows. Keep `unvaluedRows` for
categories with only missing conversions. Read cash account values with
`flow("cashFlow", scope)`. Use `gainLoss` for the selected grouping and
`fundMovements` for movement columns. The original overview remains available
for chart ordering, shares, rounding notices, closing balances and
reconciliation. Multi-year responses include sparse `flowValuation` issues by
metric and scope. The global skipped count also includes balance conversions and
cannot determine a flow's availability.

For Flow of Funds, pass the original summary or node to `fundMovements`. Gross
directions come from attributed sources. A split deposit can include both income
and an expense. Each source and ancestor carries its own `sourceIssues` for the
affected directions and movement. Allocation rows can share the same IDs without
inheriting those warnings. Their `allocationIssue` tracks missing cash movements
or missing balances and gain/loss inputs for All Funds. An unpriced trade can
leave a gain in the reconciliation movement even with two priced balances. Keep
that movement intact. For display, `availableMovement` carries the independently
priced subtotal when it differs. Affected ancestors aggregate these subtotals
before rounding. When valuation is incomplete and no movement could be priced,
show **—**.

Read `valuation` and `change` from the same `fundMovements` projection.
`valuationIssue` and `changeIssue` describe the row’s own scope. Cash valuation
comes from revaluing cash positions and stays independent of book-wide gains.
Net and Gross include that valuation in Change, while Exclude uses movement
alone. `availableChange` supplies the priced subtotal when it differs from the
reconciliation amount. With both balances priced, All Funds retains the exact
balance change even when its split is incomplete.

For tracked holdings, collect movement as FIFO applies the postings. Trades use
their effective execution amounts. A transfer moves signed lot cost from sender
to recipient, including the portion that closes opposite lots. A carry across
the period boundary uses the basis removed or added inside the period. Recorded
statement adjustments still affect FIFO and valuation but contribute no
movement. A priced movement that offsets another still counts as activity.

While a transfer is pending at the cutoff, the holding transaction is absent.
Use the actual balance posting in the closing clearing bucket. The posting's
owner is distinct from the accounts used for category classification. For
display, replay the priced in-range leg on private opening lots together with
the other postings of that unit. Use the same chronological transfer engine for
both sides and any onward transfers. A lot spent by a pending withdrawal is then
unavailable to a later transfer. If no lots can be carried, the usual market
fallback uses the overview's rate cache.

When closing valuation is incomplete, the sender retains the available FIFO
basis and clearing retains the posting's converted amount. A missing posting
quote affects both movements. Ignore pre-period legs already reflected in the
opening balances and keep reconciliation on its original amounts.

Priced postings that offset still contribute a valued zero. Multi-year reports
count bookings in the existing opening and closing balance queries so transfers
between non-cash accounts remain visible too. Exclude recorded valuation
adjustments when checking for movement. When priced adjustments cancel out
beside an unpriced account, both Allocation and Sources & Uses retain the
measured zero in the group's valuation and change. Idle zero balances contribute
no pricing evidence. After reserving any separate fees, an unpriced internal
exchange affects allocation alone. The net headline uses the overview's Savings
or Cash Flow even if source attribution failed.

A discarded exchange marks every affected holding, while the skipped count still
counts individual failed conversions. A priced lot match counts as valued
realized activity even when gains and losses offset and a remaining open lot
lacks a closing quote.

### 3. Preserve the range when opening details

**Depends on 1.** Update the
[report links](../src/routes/$accountBookId/report/route.tsx), shared period
filter, [booking bounds](../src/shared/transactions/transaction-period.ts) and
gain/loss reconciliation. Pin the resolved span before navigating. Enforce the
same bounds in loaders before the picker renders. Retain account-specific
eligibility and the existing fallback to the booking month for an out-of-range
transaction. Derive the opening balance label from the actual start and book
start, independently of Compare With.

**Acceptance and verification.** Exercise direct URLs, Back and reload in route
tests and focused stories. Follow a category to its ledger, an account to its
gain/loss explanation and a fund movement to Transactions. A 2021–2025 link
still shows those years in 2027, even for a category created in 2025. Actual
amounts reconcile to Total. Check restoration of the unit and path in package 5.

### 4. Show annual actuals in the History card

**Depends on 1 and 2.** Add a multi-year path in the
[History controller](../src/routes/$accountBookId/report/-history/use-history-view.ts).
Its existing Yearly view requests earlier comparison periods and the controller
also loads monthly points. Instead use the existing
[annual window](../src/server/period/history/history-window.ts) with an
exclusive `before` cursor and the resolved year count. For 2021–2025 request
five years before 2026. Skip comparison and monthly requests.

Keep metric and scope selection. Use the selected scope's overview total for the
annual line, including refunds and zero years. Label it **Annual Average** and
show the covered years. Suppress it for a single year or unavailable value.
Carry through
[incomplete flow and balance flags](../src/server/period/history/period-history-types.ts).
Mark partially valued years and show a gap for an unvalued year. Extend the
response where the current flags cannot distinguish missing values from zero.
Validate revision, currency, scope and dates on each response. Discard stale
responses, offer Retry on failure and Reload Report on mismatch.

**Acceptance and verification.** Add History request and chart tests for all
three year counts, a zero line, the repair example, a scoped refund, closing Net
Worth and a stale response after navigation. For the July 2023 book, show
exactly two annual points and divide the total by two for the reference line.
Switching Show As keeps the same points, scale and line. A failed chart leaves
the report usable.

#### Annual History contract

For fixed multi-year links the Period card sends `annualReport: true` on the
existing yearly History request. The exclusive cursor is the year after the
resolved cutoff. The page size is the actual year count. The first batch
supplies all metric totals and scope options, including offsetting and unpriced
activity. A scoped request uses the same window. Neither request loads an
opening balance, earlier comparisons or monthly points.

Annual report metrics use a separate cache key because standalone History
retains its original scope rules. Incomplete years stay out of the cache. Their
`incomplete` flags describe the whole point and `valuation` identifies partial
or unavailable figures after applying the selected scope. Show a warning for a
priced subtotal and a gap for a missing valuation. An inactive year remains
zero.

Keep the original overview stable across Show As changes. The card reads the
selected scope's signed total and eligible Annual Average from
`buildPeriodDisplay`. Year-end balances have no reference line. Retry a failed
request inside the card and offer Reload Report for a changed revision,
currency, scope or window.

### 5. Release 3 Years, 5 Years and 10 Years

**Depends on 2–4.** Wire the shared picker and Show As into the
[Period page](../src/routes/$accountBookId/report/-page-view.tsx) and its
[session state](../src/routes/$accountBookId/report/-selector/-page-session-state.ts).
Apply the surface rules together. Preserve chart and table choices, expansion
and drill paths. Follow the [report UI conventions](ui/reporting.md) and
[translation guide](translations.md). Update routing, reporting and server docs
with the shipped rules.

**Acceptance and verification.** In Storybook, walk the grocery example from the
selector through nested DataGrid rows, bars, History and Back. Check both
groupings, reconciliation, keyboard and touch, narrow screens and all supported
languages. Confirm the old Month, Year and 12 Months defaults, comparisons and
trailing markers still work. Record requests while toggling Show As. None of the
three presets needs new data to switch units. On the July 2023 book, switch
between presets and verify the label changes from “2 of 3” to “2 of 5” to “2 of
10” while the dates and amounts stay the same.

Before release, measure a sparse book and a busy book with multiple currencies,
holdings and transfers. Use books with at least ten complete years. Compare each
preset against a single year with cold and warm caches and a payload beyond the
[2 MiB cache limit](../src/server/period/cache/period-base-data-cache.server.ts).
Record latency, query and provider counts, response size and peak memory for
overview, annual History and detail loads. Stay within the existing
[read budgets](resource-limits.md) of 60 seconds and 250 provider attempts per
request. Block release on timeouts or truncated results. Identify the slow
reader and rerun the affected checks after fixing it.

### 6. Offer Monthly Average on Year and 12 Months

**Depends on 5.** Reuse Show As and the complete-month rule for Year and 12
Months. Keep Total as the default, preserve their existing History views and
clearly label their trailing windows.

**Acceptance and verification.** Check a full year, a shortened rolling range
and a mid-month cutoff. A user returning to Total sees the original comparison
preference. No average includes a partial month as a whole month.

On Year and 12 Months, read the effective start from the later of the book start
and report start. Keep the existing UTC cutoff. Restore each range's saved unit
independently. While averaging, both History views retain the selected scope and
actual amounts. Omit earlier years and the trailing line, including their
requests, until Total resumes. See the
[report navigation rules](routing.md#search-parameters).

### 7. Add All Time and All Complete Years

See the [lifetime report contract](server/reporting.md#lifetime-reports),
[pin format](routing.md#search-parameters) and
[benchmark results](multi-year-read-benchmarks.md#lifetime-checks-on-december-31-2026).

**Depends on 5.** Extend the shared resolver, picker, cache keys and drill-down
links for both choices. Resolve the dates once per request and pin both bounds
for details. Keep each preset's identity when both resolve to the same dates.

- **All Time** runs from the book's start through yesterday in UTC. Show an
  empty state if no day has ended yet. Label partial History bars with their
  actual dates and omit the annual line if either end is a partial year.
- **All Complete Years** starts on the first January 1 on or after the book
  opened and ends on the last completed December 31. Reuse the fixed presets'
  rules for averages, History and short books without the ten-year cap.

Page long History ranges with `nextBefore` within the
[100-year request limit](../src/shared/resources/resource-limits.ts), merge
scope options across batches and reject mixed revisions. Keep one range
calculation for the overview. If it exceeds the read budget, bound the
underlying reads and preserve opening positions, FIFO and transfers across
batches before exposing either range.

**Acceptance and verification.** Test the July 2012 example in the resolver and
a picker story. All Time shows 15 annual points including both partial years.
All Complete Years shows 13 points and divides a single €1,560 expense in 2020
by 156 for €10 per month. Bookings in 2012 and 2026 appear only in All Time.
Check closing balances and pinned links for both ranges.

Cover a book opened today, a January 1 opening and rollover, a scope present
only in an early batch, a failed later batch and a book longer than one History
page. Verify that no partial result looks complete and detail links preserve the
cutoff after midnight. Repeat the measurements from package 5.
