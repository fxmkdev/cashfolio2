# Reporting

Scope: `apps/cashfolio-app2`; source paths are relative to that app.

[UI patterns](../ui-patterns.md) ·
[Architecture and ownership](../architecture.md)

## Amount formatting

Use `reportAmount` in the Dashboard route for analytical amounts. Show whole
currency units in tables, embedded History figures and monetary changes. Summary
cards use compact notation from 100,000. Labels inside charts use it from
10,000. Apply the thresholds to the absolute value after dividing by the period
count. Use the user’s locale and up to three significant digits. If the locale
has no abbreviation at that scale, keep all whole digits. Keep chart axes and
percentages at their existing precision.

Show a nonzero magnitude below one as `<$1` or `-<$1` in US dollars. Preserve
the sign position used by the locale, such as `CHF-<1` in Swiss German. Keep
zero, missing values and partial conversion warnings. Calculate each label from
its own total and divisor. Rounded rows can differ from a rounded total.
Sorting, filtering, chart geometry and calculations use the underlying values.

Hover, focus or tap a card or grid amount to see standard currency precision.
For averages, include the original total and period count for both the baseline
and the change. A tap on a card also selects its metric when History is
available. The amount beside the allocation breadcrumb reveals the current
group's total. In Other Allocation, Escape dismisses the tooltip before it
closes the dialog. Keep standard precision in chart tooltips, Explore Flows menu
items, transaction lists, gain/loss details and the Flow of Funds
reconciliation.

## Period selection

Reports, Transactions and eligible ledgers share the same picker. **Quick
Picks** shows the dates next to each choice. Selecting a row applies it
immediately. **Last 12 Months** ends with the most recently completed UTC month.
The last 3, 5 and 10 complete years end in December. Omit shortcuts that would
duplicate **All Complete Years** or promise more history than the book contains.
For matching dates, keep the active choice or the first calendar shortcut. For
example, **Last Year** replaces **All Complete Years** on a book with one
complete year unless the lifetime preset is selected.

Use **Select Another Period** for free selection. **Months** precedes **Years**.
Choose one unit or two endpoints in either order. The preview includes both
endpoints, even across calendar pages. **Apply** commits the draft. Cancel,
Escape and returning to Quick Picks discard it. Returning restores focus to
**Select Another Period**.

Previous and Next show the destination dates and move by the selected number of
calendar units. July 2025 through June 2026 moves back to July 2024 through
June 2025. Disable a direction that would shorten the requested step. A report
includes dates through yesterday UTC. The current month or year stays empty
until its first day closes. Direct booking searches include today and scheduled
entries. Dashboard links keep the exact dates shown in the report.

### Dashboard header

The period heading opens the shared picker. It stays pinned with the navigation
arrows and report controls as you scroll. Coverage dates and availability
messages appear at the top. The display unit and any active comparison stay
visible throughout the report.

When the report gets narrower, **View** holds **Group Accounts By** and
**Compare With**. On phones it also holds **Show As**. The available report
width accounts for the sidebar.

Changing the period or comparison from the header keeps the current card in view
while History and comparison rows resize. If the card itself disappears, return
to the summary or the empty report.

### History timeline

The Dashboard has one timeline. The report controls its figures, comparison,
scope choices and highlighted dates. The chart controls its own visible dates
and grouping. Panning, zooming and selecting a point leave the URL, summary
cards and breakdowns alone. **Show As** leaves History in actual amounts.

- **Report** shows the calendar units covering the report. A single month opens
  on one point. Choose **1Y** for up to a year of context. Start in **Monthly**
  for month, year, rolling and custom month reports. Start in **Yearly** for
  year ranges, fixed spans and lifetime reports.
- Count back from the last report unit for **6M**, **1Y**, **3Y** and **5Y** in
  Monthly, or **3Y**, **5Y** and **10Y** in Yearly. Hide unavailable and
  duplicate choices. **All** and the navigator include later activity through
  yesterday UTC. Keep native AG Charts range buttons and their compact menu.
- Snap the navigator to whole units. Offer keyboard buttons to move or zoom by
  one unit. Changing grouping covers the same dates and switching back restores
  them until the next range adjustment. For 2025 Groceries, **3Y** shows 36
  months or three years ending in December 2025. Only 2025 is shaded. Show the
  direction back to the report if it leaves the visible range.
- Clip actuals only at book opening and yesterday UTC. For July 2024 through
  June 2025, Yearly shows calendar 2024 and 2025. Shade July through June and
  identify the overlap separately from each point's coverage. Keep matched
  rolling windows and year-to-date cutoffs in **Compare With**.
- Keep dates and grouping when changing metric, comparison or scope, including
  **Show History**. A new report returns to **Report** with the chosen grouping
  and any still available scope. A new book starts fresh. Keep the last verified
  window during same-view loads, cancellation and errors. Allow a retry or
  reload for a changed snapshot. **Cancel** returns to the verified window. If a
  grouping has no loaded window yet, it stops the request. **Resume Loading**
  continues from the first missing page.

Keep the plot and controls in place while History loads. Show the AG Charts
loading overlay over the last verified data when a range button needs more
history. For navigator and zoom gestures, wait for the coalesced request. Cached
ranges switch immediately. Keep **Cancel** inside the plot and let a new range
replace the pending request. If there is no verified range yet, reserve the
chart area for loading, resume and recovery actions. While fetching extra data
for a rolling average or cumulative line, show a spinner in **Lines** and keep
the chart usable.

The desktop card gives the chart 420 px including its native range controls and
navigator. On narrow screens the header wraps and the chart height adjusts to
the viewport. **Expand Chart** fills most of the window or the full screen on
phones. It resizes the same chart without fetching data. Changes to the metric,
scope, grouping, range, lines and selection carry back to the card.

**Restore Chart** returns to the same page position and focuses **Expand
Chart**. Escape dismisses an open menu first, then clears a selected point, then
closes the expanded view. Following a point action leaves the expanded view.
Back restores the point in the regular card and focuses **Explore Period**.

### Compare Metrics in Dashboard History

Open **Compare Metrics** to start with the current metric and scope. Choose two
or three distinct series from the same family. **Income vs. Expenses**,
**Savings vs. Gain/Loss** and **Assets vs. Liabilities** fill the editor with
book totals. Edit the choices before selecting **Apply**. Changing the first
series to another family clears incompatible choices.

- Period amounts use grouped columns. For example, compare two expense
  categories with total Expenses. Closing balances use lines with markers on
  closing dates. Compare individual accounts under Net Worth to keep their
  signed balances.
- The legend shows each current report total or closing balance. **Compare
  With** still applies to other cards. It adds no baselines or changes to this
  chart. Hover, select a point or use **Explore Period** to inspect the same
  dates across series. Detail links are available in the single-metric view.
- Keep the selection across report changes. Flag unavailable scopes and restore
  them when available again. A priced zero remains selectable. Missing
  valuations leave gaps and partial amounts keep their warnings.
- **Edit Comparison** reopens the selection. **Stop Comparing** restores the
  previous metric and its available settings, including Lines or Breakdown.
  **Show History** or a summary card selection opens that requested view.
  Monthly and yearly grouping, visible dates and chart expansion remain usable
  during comparisons.

See the Storybook examples for period amounts on
[desktop](compare-metrics/amounts.png) and
[mobile](compare-metrics/amounts-narrow.png), and for closing balances on
[desktop](compare-metrics/balances.png) and
[mobile](compare-metrics/balances-narrow.png).

### Income and Expenses in History

The Dashboard opens **Total**, including when using **Show History**. Choose
**Breakdown** on Income, Expenses or a category group to see one level of the
hierarchy as stacked columns. The four largest children across the entire
visible window get their own colors. The order is the same for every column.
Expand **Other** for the remaining categories. Recalculate the ranking after all
pages for a new window arrive. Keep colors for categories that remain in the top
four. If the visible window has no activity, show the empty state and keep the
range controls available to find earlier categories.

Select a segment or use **Explore Period** to see amounts alongside the legend.
The tooltip shows the same amounts and period total. A partial amount includes
only priced activity. An unavailable amount has no bar. List fully unpriced
dates above the chart, group adjacent gaps and omit those dates from Explore
Period. Zero activity remains selectable. Category amounts can round
independently of the total.

Choose a category in the legend or inside Other to explore it across the same
dates. For example, choose Food to see Groceries and Dining Out, then Groceries
to see its Total and open its Category Ledger for the selected month. Use the
breadcrumb to return to Food. Keep the selected period if still available. If a
range change is pending or has failed, drill into the dates still shown. Groups
found only in older dates are also available, even when their report total is
zero. Choosing a historical parent in the Metric picker opens its Total. These
extra choices stay local to History. Hide optional lines in Breakdown and
restore the line settings on returning to Total.

### Exploring embedded History

Select a bar or balance marker in the Dashboard's History card, or use **Explore
Period** to select the same dates by keyboard or touch. A separate action opens
the destination. Escape clears the selection and returns focus to the picker.
Zero values are selectable. Optional lines, reference lines and missing
valuations have no action. Keep partial valuation warnings with the value. Use
pricing for the full calendar point and selected scope.

Keep the chosen bar outlined or balance marker ringed while hovering elsewhere.
Shade the chosen bar's column so a zero value stays visible. The picker and
selection summary use the same localized month or year. Show exact dates for
partial periods and include the closing date for balances.

**Dashboard** opens the book for the point's dates. Show **Current Period** when
those dates are already open. Standalone History keeps its double-click
behavior. Both views use the same rules for detail links.

- Income and Expenses offer **Category Ledger** for a single real category.
- Cash Flow and Net Worth offer **Account Ledger** for a single real account.
- Gain/Loss offers **Gain/Loss Reconciliation** for an account in either
  grouping, including supported virtual accounts.
- All other metrics and aggregate scopes offer only the Dashboard.

Use the point's actual dates for every action, including partial opening and
closing periods, even when a point extends past the report. A balance shows the
closing date and opens the period ending on that date. Browser Back restores the
source dashboard, metric, scope, grouping, visible dates, point and picker
position after the needed pages load. Changing the selection, chart view or book
revision invalidates the saved point. Embedded History requests pricing evidence
for each metric and scope, including partial comparisons. An unavailable close
leaves a gap while a valued zero remains selectable.

## Complete calendar years

Short books exclude a partial opening year. All complete years count, including
inactive years. **Show As** defaults to **Annual Average** for two or more
years. Switch to **Total** or **Monthly Average** without loading new data. A
single complete year defaults to Total and offers Monthly Average. Month remains
Total only.

**All Time** starts at book opening and includes yesterday in UTC. Show an empty
state until a day has ended. Default to Total even when both averages are
available. Require at least two whole calendar years for Annual Average or two
whole months for Monthly Average. A partial unit at either end rules out that
average. Label partial History bars with the actual dates. Keep closing balances
dated and unscaled.

**All Complete Years** includes every complete calendar year since opening.
Apply the same defaults and short-book behavior as the fixed spans. Neither
lifetime choice has end-year arrows, comparisons or trailing requests. Remember
each choice's display unit independently.

Year defaults to **Total**. The Dashboard opens on **Last 12 Months**. Rolling
12-month periods default to **Monthly Average** when available and **Total**
otherwise. Offer **Monthly Average** only if the later of the report start and
book opening is day one, the cutoff is month end and the range covers at least
two months. Explain an unavailable choice. Show the effective dates and use the
entire month count, including inactive months. For example, a book opened
October 1 with a rolling cutoff of December 31 divides by three. An October 2
opening keeps Total. Never round either boundary to make an average available.

History shows actuals. The selected unit sets the initial grouping. Label
partial edges with their actual dates. A custom month range defaults to Total.
For eligible ranges, single comparisons work in Total, Monthly Average and
Annual Average. Divide both flows and their difference by the same unit count.
Compute percentage changes from totals. Keep balances, rates, History and
individual bookings unscaled. Suspend a saved Historical Average while it is
unavailable and restore it when eligible.

For each flow in the selected report, use the same pricing status in Total and
Monthly Average. Show a dash and omit the change when the selected amount is
unavailable. Mark partial subtotals, tooltips and changes with a warning. Keep a
measured zero when priced transactions cancel. Both History views use the
selected scope's unscaled total and status. An unavailable total leaves a gap in
the selected Yearly bar. Monthly bars keep their own actual amounts. Monthly
History offers an expense category in the picker when at least one month has a
nonzero converted amount. A category with only unpriced bookings is absent from
the initial picker. Breakdown still shows it as unavailable and adds it to the
picker while exploring its path. If an earlier priced month makes a category
eligible, use the selected month's own pricing status for its History total.
Keep monthly scope lists separate from annual and standalone cache entries.

### Display model

Use [`buildPeriodDisplay`](../../src/shared/reporting/period-display.ts) for
each flow, group, leaf and pinned total. Keep original shares, signs and
ordering. Focus or tap a grid amount to inspect its total and divisor. A warning
indicates partial conversion. A dash indicates an unavailable value. Savings
Rate uses total savings divided by total income. Keep closing balances and
allocation dated and unscaled in both groupings.

Pass the overview and the requested unit (`total`, `annualAverage` or
`monthlyAverage`). The model divides each signed total independently. For
example, two €1 expenses over three years each show €0.33 per year on inspection
and their parent shows €0.67. Use the original total and divisor for the
whole-unit label to avoid rounding twice. Inspect averages at the reference
currency’s display precision, including currencies with three decimal places. A
partial conversion keeps the full divisor. Format comparison baselines and
changes from the unrounded quotient in cards, charts and grids. Include the
signed total change and period count even if the average rounds to zero.

Use `flow(metric, scope)` with a History scope ID or the default `total`. Use
`table` for Income and Expenses rows and retain `unvaluedRows` for categories
with only missing conversions. Use `gainLoss` for the selected grouping and pass
the original summary or node to `fundMovements` for
[Flow of Funds valuations](../server/reporting.md#flow-of-funds-valuation).

Plot unrounded amounts divided by the covered count so that even a small average
retains its share and drill target. Keep buttons for groups with no drawable
movement and for zero or unavailable gains. A valuation warning follows the same
scope in the table, chart tooltip and **Explore Flows** menu. Sankey widths are
positive, while losses and decreases keep their sign in labels and underlying
totals. Cash can show a priced gain in **Total Change** even when **Net Flow**
is unavailable. **Exclude** shows only the transaction component. The span
picker keeps keyboard focus while browsing and returns it to the trigger on
Escape or selection.

Flow of Funds shows movement figures separately from the dated **Period Totals**
reconciliation. Keep transaction details and the net worth bridge in actual
amounts. Yearly History always shows actual calendar years.

## History lines

History shows the selected scope's total or dated closing balance. **Compare
With** adds one baseline for the same scope and its signed change. Show the
baseline dates or the historical average's count and range. For balances, use
the latest eligible closing date. Show a percentage only for a positive
baseline. Keep these amounts unscaled under **Show As**. Hide the comparison
figures when comparison is off or paused.

Changing the comparison never changes the plotted dates. Flow charts keep the
zero line. The **Lines** menu offers two optional series, both off by default.
The shared tooltip shows the selected scope and each enabled value.

- **Cumulative** adds the signed amounts from the start of the report through
  each report unit, including exact partial contributions. Offer it for two or
  more report units. Carry earlier report amounts into a zoomed window and stop
  at the report cutoff. The report total stays authoritative because the
  individual bars can round separately.
- **Rolling Average** uses up to 12 complete UTC months or 5 complete calendar
  years ending at each point. Include inactive units. Skip clipped points.
  Shorten a window only at book opening, skipping a partial opening unit. Show
  the actual count in the tooltip.

Flag partial valuations. An unavailable value leaves a gap in every result that
depends on it. Use the selected metric and scope's pricing for each point,
including earlier months. Keep inactive periods and priced amounts that cancel
out as zero. A rolling average can resume once the unavailable point leaves the
window. [Earlier data](../server/reporting.md#rolling-history) never adds
visible bars.

## Dashboard comparisons

Open **Compare With** directly on wide reports or inside **View** on narrow
reports. **Previous Period** steps back by the report duration. **Same Period
Last Year** steps back one year. If both yield the same dates, keep the active
shortcut or prefer Previous Period. Apply shortcuts immediately.

Hide Previous Period and pause a saved choice if the comparison closing date
predates the book. If the book opened during the previous period, label the
shortcut **Closing Balance** with its date. Only balances can be compared until
the whole interval is covered.

**Select Another Period** asks for a starting month or year. Highlight the same
number of units as the report and preview the exact dates before **Apply**. The
comparison must start earlier and be covered by the book. It can overlap the
report even when the preceding period is unavailable. Reopening the picker shows
the comparison dates through the effective cutoff. Back, Cancel and Escape
discard the draft. Keep the chosen start fixed across compatible reports.

For a report in progress, match the last included day in the final month or the
month and day in the final year. Cap at month end. A completed February includes
leap day when comparing with a leap year. A year through February 28 still ends
on February 28 in a leap year. Lifetime reports omit comparisons.

When **Compare With** is active, the subtitle under the period title shows the
chosen date range or the historical average’s period count and range. For a
month or year in progress, the subtitle gives the cutoff. On narrow screens, the
comparison name stays visible and the full subtitle moves into the details
popover when dates are available. **Show Comparison Details** lists the exact
dates used, including shorter months, and explains which periods qualify. Each
period must start on or after the book’s first day and counts equally. A zero
value counts toward that metric’s average. For example, a month without bookings
can still have unrealized gains. The dates come from the same validated history
as the summary cards.

Summary cards show a shared warning when comparisons use incomplete totals. The
History card also checks pricing for the selected metric and scope. If a
required flow period or the comparison closing balance is unavailable, show the
baseline dates with a missing valuation message and omit the change. A partial
baseline keeps its available amount and warning.

Net Worth, Assets and Liabilities use the comparison closing balance. Keep its
date above those cards and in the popover, even when there are too few periods
to average. Hide the subtitle when comparisons are off or unavailable for the
report type.

## Flow of Funds

Flow of Funds is the last card on the Dashboard page. It spans the full width
below the analysis cards on desktop and mobile. All Funds is the default. Cash
uses accounts marked Include in Cash Flow, including their internal transfers in
transit. Net Flow and Total Change sit above the full balance reconciliation in
every chart and table view. The amounts stack on narrow screens, leaving the
full width of the card for the selected breakdown.

- Sources & Uses shows a Sankey with sources on the left and uses on the right.
  Select a group once to add a column of children. Its original amount and
  siblings stay visible. Triangles identify drill-downs. Select the group again
  to collapse it, or select a different group on that side. The two sides expand
  independently. Expanded branches use stronger colors and outlined nodes. When
  at least three columns fit, immediate children show the amount in the report
  currency before the name so long names can shorten. Hover or click within 8
  pixels of a thin ribbon or node to target the nearest flow. Tooltips show the
  full name and amount.
- Double-click a group's node or ribbon to show only the group and its immediate
  children. The breadcrumb includes the group's amount. Double-click empty chart
  space to return to the overview with both prior expansions. Explore Flows
  keeps its usual expand, collapse and detail actions.
- The Gains/Losses control applies to the Sources & Uses chart.
  - **Net** (default) shows one violet Net Gain on the left or Net Loss on the
    right. Select it to see which accounts gained or lost value. When gains and
    losses cancel exactly, use **View Gains/Losses** even if there are no
    transactions. The action is hidden when there are no valuation
    contributions.
  - **Gross** shows separate violet Gains and Losses branches in the overview.
    Both Net and Gross include valuation in the Increase or Decrease and compare
    the result with Total Change.
  - **Exclude** shows transaction flows only and compares the result with Net
    Flow.
- In the focused Gains/Losses chart, gains enter from the left and losses leave
  on the right. Gross gains, gross losses and the net amount appear above the
  chart. The violet remainder shows how the net amount reaches the overview. It
  has no further drill action. Explore either side by account, then use Up or
  the scope breadcrumb to return to the previous overview.
- Explore Flows provides keyboard and touch access to the same groups and
  details, including small flows and labels that do not fit. The scope and the
  balancing Increase or Decrease have no drill action.
- The overview can show up to five columns. Deeper paths or limited space
  trigger a focused view. This automatic view includes the immediate parent and
  siblings when three columns fit. Up returns to the parent in the overview if
  its children fit there, or in focus if space is limited. The scope breadcrumb
  restores the overview with its prior expansions. Collapse All clears both
  branches and focus within the current diagram.
- AG Charts uses center alignment and data order. The chart keeps original links
  first, then adds the outer columns. Native layout can move nodes as space
  changes. Height depends on the busiest column.
- In Cash, the chart and Explore Flows show the net flow for each financial
  account before grouping. For example, receiving 3,000 from a reserve and
  returning 2,000 shows a single inflow of 1,000. Select it to see both
  transactions. Separate accounts in the same group never cancel each other.
  Accounts with equal inflows and outflows remain available in the table.
- Income categories contribute inflows and Expense categories contribute
  outflows.
  [Refunds use balance accounts](../server/reporting.md#income-expenses-and-refunds).
  Select a category to see transactions for that direction. The Sources & Uses
  table and balance reconciliation retain gross inflows and outflows.
- **Group Accounts By** applies to financial accounts in Sources & Uses,
  including Cash counterparts and Gains/Losses in both scopes. Income and
  expenses keep their category paths. For example, buying shares can show up
  under Equities while the fee stays under Expenses. The chart, Explore Flows
  and the table use the same grouping. Each grouping remembers its own chart
  focus, drill paths and expanded rows. In Asset Class, transaction dialogs
  retain the full account path. Synthetic Transfer Clearing entries show the
  clearing label once, followed by the unit.
- Allocation uses signed horizontal bars for movements and valuations. Group
  Accounts By switches its hierarchy. Positive movement on a negative balance
  can reflect debt reduction. Offsetting groups with no visible bar have a
  separate drill action. The table includes opening and closing values.
- Allocation has its own Include Gains/Losses switch for the violet series. Both
  tables and the numerical reconciliation always include valuation effects.
- Open a source or use to see attributed transactions, then open an individual
  transaction in Transactions. Real account movements open the ledger. All Funds
  valuation rows open the existing gain/loss explanation. Cash valuation details
  show recorded adjustments and link to the account explanation. Clearing opens
  its contributing transfers.
- Scope, view, display mode, valuation visibility, drill paths, focus and table
  expansion use per-book session storage. A previously disabled Include
  Gains/Losses switch initializes Sources & Uses to Exclude. Subsequent changes
  are independent. Only the period is in the URL.

## Period Breakdown Drill-Down Pattern

The category breakdown offers Expenses and Income. A saved Cash Flow selection
falls back to Expenses and preserves the display mode and both category paths.
Cash Flow remains available in the summary and History. For cash movements,
select Cash in Flow of Funds.

- Income and Expenses use one horizontal bar per category at every drill level.
  Use the automatic category palette and label categories on the axis. Omit the
  category legend in all comparison modes. Allocation donuts keep their bottom
  legend.
- When Compare With is enabled, show a compact key above the bars for the
  current period and the selected comparison. Use one vertical tick at the
  selected comparison amount, including zero. Keep categories with only prior
  activity. Omit the tick for an unavailable comparison or when **Compare With**
  is set to **No Comparison**.
- The tooltip shows Amount and Share. During comparison, include the baseline
  and signed change once in the tooltip. Show a dash for Share when the total is
  zero or defensively when it is negative.
- Double-click a current bar to drill into a group or open the current ledger. A
  marker outside the current bar never opens a ledger. A single-period
  comparison cell in the table opens the exact ledger dates, even when it shows
  a dash for a missing rate. Historical averages have no ledger destination.
  When the yearly average is the baseline, keep one average column with date
  ranges in its header tooltip. Label skipped-conversion warnings by window and
  show only one warning for a shared average.
- AG Charts callbacks have no source datum for waterfall totals/subtotals. Use
  `itemType` to identify aggregate bars and the existing contribution model to
  format Savings and Total Return. Aggregate bars do not drill down.
- Style both waterfall total types through `item.total`; top-level `total`,
  `subtotal`, and `itemStyler` options are unsupported.
- The selective registry in `src/ag-chart-modules.ts` uses
  `StandaloneChartModule` for allocation donuts and Flow of Funds Sankey charts.
  Keep the individual series modules and `CrossLinesModule` for zero lines and
  current-period bands.
- Keep shared tooltips for other Cartesian charts with two or three series. For
  example, hovering over a History period shows its value, rolling average, and
  cumulative value when enabled. Balance charts show a single value.

- Dashboard route (`src/routes/$accountBookId/dashboard/route.tsx`) supports
  drill-down in:
  - Expense/Income charts (`Bar`)
  - Assets/Liabilities Allocation charts (`Donut`)
  - Gains/Losses chart (`Waterfall`)
- Double-clicking a drillable chart node drills into its children.
- Allocation offers Donut and Table. Expenses and Income offer Bar and Table.
  Defaults are Donut for Allocation and Bar for Breakdown. Existing per-book
  session storage remembers the chosen mode across reloads, navigation, period
  changes, and grouping changes. Legacy Allocation Bar choices become Donut;
  legacy Breakdown Donut choices become Bar. Table choices and hierarchy drill
  paths are preserved.
- Breakdown bars are horizontal and ranked by descending amount, with the
  largest value at the top. Ties retain source order. Long category lists scroll
  within a 440px chart viewport. Full names, locale-aware amounts, and
  percentages remain available in tooltips.
- Allocation donuts show at most five slices at each drill level. Above five
  categories, show the four largest plus Other last; ties retain source order.
  Other combines the remaining displayed categories without changing hierarchy,
  totals, or existing rounding warnings. The Table view retains the full
  hierarchy.
- Double-clicking Other or activating View Other Categories opens an Other
  Allocation dialog using the shared DataGrid. Show names, amounts, shares of
  the original chart-level total, and a subtotal. Row actions and double-clicks
  retain group drill-down and account-ledger navigation. Close details before
  navigation or whenever the period, book, grouping, side, mode, drill path, or
  data changes. Other is a synthetic chart datum and never enters persisted
  hierarchy paths.
- Other's Actions cells support Enter and Space after Tab/arrow-key navigation.
  Nested buttons stay outside the tab order so keyboard handling follows AG
  Grid's cell focus; synthetic balances and subtotal rows cannot act.
- Synthetic transfer-clearing balances remain visible in Other details and its
  subtotal, but have no ledger action or double-click navigation.
- Gains/Losses processes each native double-click once across the chart's node
  and single-item container handlers, including across rerenders. A unit with
  one account still opens the account chart; opening details requires a separate
  account double-click. A background double-click retains the single-item
  shortcut.
- Leaves have no further hierarchy to drill into. Supported account leaves can
  navigate to a ledger or gain/loss reconciliation for the selected period.
- Allocation and Gains/Losses support Account Structure and Asset Class →
  Subclass → Investment Group → Account. Investment groups use currency or
  cryptocurrency codes, security symbols (combining trade currencies), or Total
  Value Accounts for Total Value tracking. Retain the investment level even when
  it contains one account. Account metadata drives G/L navigation from chart and
  table leaves to the unified explanation, including calculated holdings,
  recorded adjustments, and supported synthetic amounts. Do not infer a
  destination from node-ID prefixes.
- Asset-class nodes drill into investment groups, which drill into accounts.
  Both group levels expand/collapse in tables and do not open a ledger.
- In Dashboard's Asset Class view, account leaves show their full current
  account group path. Chart labels and tooltips use `Parent / Child / Account`;
  table cells show the account name above a smaller, dimmed, wrapping parent
  path. Table filtering and tooltips include the full path. Account Structure
  already supplies the group context and keeps account names alone. Ungrouped
  accounts and synthetic G/L entries retain their names without an invented
  path.
- Allocation processes each native double-click once across chart node and
  single-item container handlers, so opening an account requires a separate
  double-click after entering its investment group.
- Keep drill state local to the page and scoped per card/type, preserving each
  side/path when toggling chart mode or breakdown side. When a comparison is
  active, wait for the combined category tree before pruning saved Income or
  Expenses paths. A group can exist only in the comparison window.
- **Group Accounts By** in the [Dashboard header](#dashboard-header) applies
  together to Assets, Liabilities, Gains/Losses and Flow of Funds charts and
  tables. It defaults to Account Structure and uses per-book session storage.
  Income and Expenses always use their category hierarchies.
- Preserve allocation and G/L drill paths separately per grouping, and namespace
  expanded-table storage by grouping. Legacy allocation paths belong to Account
  Structure; legacy G/L paths belong to Asset Class. Chart type choices survive
  switching. Recreate the table when its expansion-storage key changes. When
  switching account books, hydrate the destination book's session state before
  clamping paths or writing preferences under its storage key.
- History's Gain/Loss View contains **By Account Structure** and **By Asset
  Class** navigation headings, in that order. Clicking or pressing Enter on a
  heading only toggles expansion; it keeps the dropdown open and preserves the
  chart selection and URL. Actual groups/classes and the Gain/Loss total remain
  selectable. Search paths and scoped chart descriptions include the grouping.
- Grouping does not change total amounts. Allocation footers and chart totals
  use the rounded sum of exact balances. G/L footers use exact contribution
  aggregates. G/L waterfalls use the displayed group amounts without a separate
  Rounding bar. Their Total tooltip retains the selected scope's authoritative
  total and explains rounding when it differs from the sum of displayed groups
  at cent precision. Waterfall geometry follows the displayed group amounts.
- Show an `Up` action and breadcrumb context (`All Expenses` / `All Income` /
  `All Gains/Losses` -> group path) directly above chart views.
- Persist Period card state in `sessionStorage`, scoped by `accountBookId`,
  including:
  - chart/table mode toggles
  - breakdown side toggles
  - per-card drill paths
  - table expand/collapse state
- Gains/Losses card persistence keys:
  - `selectedGainsLossesChartType` (`"waterfall"` by default, `"table"` when
    toggled)
  - `drillPathByGainsLosses` (node-id path for current chart drill level)
- Keep only the selected period (`period`) in route search params.
- Clamp stale drill paths to the nearest surviving saved ancestor when refreshed
  data or a different period no longer contains a node. For Asset Class G/L,
  reconstruct that ancestor’s current stable-ID path after a reparent. Reset to
  the root only if no saved ancestor survives.

### Show History from a breakdown

Use **Show History** on a table row, or select a chart item and use the button
above the chart. The selected bar, waterfall column or allocation slice stays
outlined after the pointer moves away. A subtle band also marks the category on
charts with axes. Clear the selection to return to the current drill level. Keep
double-clicks for drilling down, opening ledgers and viewing gain/loss details.
The table action also works with Enter or Space.

- Match Income and Expenses by category or group ID. Match Gains/Losses by the
  exact node in the active grouping. Use the metric total at the root and in the
  pinned total row.
- For individual balance accounts, **Show Net Worth History** shows signed
  balances, including negative values for debts. This also works for accounts in
  the **More Actions** menu in Other Allocation, alongside **Open Ledger**.
  Close the dialog before focusing History. Allocation groups can span both
  sides of zero, so omit their actions along with virtual balances and the Other
  subtotal.
- Offer actions only when the embedded card has current data and the requested
  scope is available. A comparison or average alone cannot establish a match.
  Keep the selected period, grouping, comparison, display unit and drill state.
  History keeps its time scale and shows actuals.
- Focus the History heading below the sticky toolbar, even on repeat selections.
  Keep the card in place while data loads until the reader scrolls. If Back is
  still restoring a chart point, **Show History** cancels that pending selection
  even when the reader chooses the same scope.

## Balance-based Dashboard and History Allocation

Assets include positive period-end account balances; Liabilities include the
absolute values of negative balances, regardless of the stored account type. The
Account management uses a stable balance-account hierarchy. Dashboard allocation
tables/charts and History totals use the same rule. An overdrawn asset account
appears under Liabilities and an overpaid liability account appears under
Assets, retaining its original group path and ledger link. A group can appear on
both sides, with only the relevant accounts on each side. Category roles,
cash-flow inclusion flags, and signed ledger/import conventions do not change.

History's Assets and Liabilities nodes are selectable aggregate totals without
children. Net Worth contains the complete Balance Account hierarchy, including
archived accounts, zero-only accounts, and empty groups. Account selections show
signed balances across zero; groups sum their descendants' signed balances. The
same scope applies to the opening baseline. Tree nodes, selected labels, chart
headings, series, and tooltips use existing account/group names without a
"Balance" suffix; full paths remain searchable to disambiguate duplicate names.
Real account selections support double-clicking a period to open its ledger.
Groups, virtual accounts, and the opening baseline do not have ledger
navigation.

Assets, Liabilities, and Net Worth History charts omit legends. Net Worth uses a
single continuous signed area series, segmented at zero with green positive
regions and red negative regions. Zero balances remain real chart points rather
than gaps. All balance charts hide permanent markers, regardless of whether the
scope supports ledger navigation. Hover/focus highlighting retains the
corresponding sign color (green at zero), tooltips, and real-account period
double-click navigation. Tooltip symbols match the chart colors: green for
Assets, red for Liabilities, and the hovered balance's sign color for Net Worth
(green at zero). Storybook stories can set `parameters.colorScheme` to `light`
or `dark` to force the Mantine and grid themes consistently for visual
verification.

Legacy History links selecting an account/group under Assets or Liabilities move
that selection to Net Worth. Explicit `netWorthScope` takes precedence;
aggregate links remain unchanged, inactive legacy scope parameters are
discarded, and deleted/invalid scopes fall back to Net Worth total. Canonical
URLs use `netWorthScope` and remove `assetScope`/`liabilityScope`.
