# Routing

Scope: This document describes `apps/cashfolio-app2`. Unless noted otherwise,
paths are relative to that app directory.

Related docs:

- [Module ownership and import boundaries](module-boundaries.md)
- [Server functions](server-functions.md)
- [Account list valuation and reference balances](valuation-reference-balances.md)
- [Valuation caching](valuation-caching.md)

## TanStack Router

- File-based routing in `src/routes/`
- `src/routes/__root.tsx` - root layout with AG Grid + AG Charts module
  registration, Mantine providers, and color scheme sync
- Route files use `createFileRoute` with `loader` for server-side data fetching
  and `component` for rendering

### Not Found Pages

The root route provides a standalone Mantine 404 page for unmatched URLs and
missing or inaccessible resources. The router uses `notFoundMode: "root"` so the
page renders outside account-book and Admin shells and requires no loader data.
It preserves the requested URL and links to `/` with **Go to App**, letting the
home route resolve the user's current accessible book or book creation page. The
recovery link performs a full navigation to discard stale client-side book
options.

After hydration, the 404 page checks the current session through
`getAuthenticationStatus` and shows a secondary **Sign Out** button only for a
confirmed signed-in user. The native POST form reuses `/api/logto/sign-out`. The
check reads authentication context without redirecting, querying the database,
or loading profile/book data. Its response is `Cache-Control: no-store`; each
mount checks again. Sign Out stays hidden while checking, for signed-out
visitors, and if the check fails. The 404 content and **Go to App** remain
available throughout, without adding authentication to the root loader.

Server functions signal missing resources with
`throw notFound({ routeId: rootRouteId })` from `@tanstack/react-router`. Do not
throw a raw `Response` for these failures: it cannot be serialized as route
error state during SSR. Missing account-book access links use the same not-found
signal whether the book is absent or inaccessible. Ledger account lookups remain
scoped to both book and account IDs. Unexpected database errors remain server
failures; do not translate them into 404s.

### Build Diagnostics

The app uses server-side rendering (SSR) without React Server Components (RSC).
History opts out of SSR so its client-side loader can fetch bounded batches and
publish a recent chart while earlier history loads. Its route loader supplies a
refresh key so router invalidation restarts loading. The surrounding
authenticated account-book shell still uses SSR.

Fixed and lifetime multi-year links on Dashboard (including gain/loss),
Transactions and account ledgers run their route loaders in the browser. Each
price continuation then crosses a real HTTP boundary. The loader publishes the
complete result once and forwards cancellation on navigation. Month, Year and 12
Months retain their existing SSR behavior. See
[multi-year pricing](valuation-caching.md#fixed-multi-year-reads).

Dependencies such as Mantine and TanStack Router ship `"use client"` directives
for RSC consumers. These markers have no role in this app's bundles, but
Rolldown warns for each module that contains one.

`vite.config.ts` filters only `MODULE_LEVEL_DIRECTIVE` warnings mentioning
`use client` through `build.rolldownOptions.onLog`; other diagnostics retain
their default handling. Revisit this filter if the app enables RSC.

### History Presentation and Loading

History's page view owns layout, controls, errors, and empty states. Its chart
model hook owns formatting, derived data, zoom and legend state; a separate
range hook owns the chart reference and default-range lifecycle. The model stays
mounted with the page even when an empty state hides the chart. The chart
component only renders AG Charts. Configuration is assembled from common options
and separate area/flow series builders, reusing the range-control and
axis-domain helpers. Existing chart-options exports remain compatible.

The automatic loader fetches sequential batches, shrinking only when a request
exceeds a provider-attempt or read-deadline budget. Helpers validate revisions
and continuation, merge batches, and finalize scope normalization. Other errors
stop the load; explicit retry starts from the beginning. There are no retained
checkpoints, quota waits, backoff timers, or automatic revision restarts.

### Security Search

**Security Search** appears under **Tools** near the bottom of the sidebar. The
route stays at `/$accountBookId/securities` so the parent route can authorize
book access. Search results are independent of the selected book. The
client-only page composes the shared Securities view/controller with public
server functions. Validated `q` presence commits a search (including an empty
query), with optional `exchange`, `page`, `selectedSymbol`, `selectedMic` and
`range`. Drafts remain local; search/selection/page/range/close push route
state, and refresh/Back/Forward restore it. Tokens and provider display data are
never placed in URLs. A bare URL stays idle and defaults the user's persisted
exchange preference; submitted URLs are authoritative, with omitted exchange
meaning All Exchanges. See [Securities discovery](securities.md) for bounded
selection restoration, cache lifetimes, mobile focus and Storybook scenarios.

### Route Structure

- `index.tsx` - authenticated home route; redirects to the first accessible
  account book, or to `/account-books/new` when the user has no account books
- `account-books/new.tsx` - account-book creation route; creates an empty book,
  links it to the current user, and relies on the existing database trigger to
  seed only the system-managed Gain/Loss account. This route is outside the
  account-book shell and shows either a user sign-out menu or a back link to the
  source account book when opened from the account-book switcher. For the first
  book, the language selector saves immediately, independently of book creation.
  Switching languages preserves the draft. `NewAccountBookPageView` renders the
  controlled form and header actions. Its route-local form controller owns
  defaults, validation, normalization, pending state, and errors; the container
  owns loader/search hooks, locale context, return-target resolution, creation,
  notification, cache invalidation, and navigation. Successful creation
  invalidates book options before notifying and opening the created book's
  Accounts page.
- `admin/route.tsx` - Admin-only Cashfolio Admin shell route using Mantine
  `AppShell` with a left navbar. It is outside the account-book context, has no
  account-book switcher, and loads the current user profile plus locale for the
  shared user menu. Non-admin users receive a `403 Forbidden` loader response
  and see an explanatory Admin access error page.
- `admin/index.tsx` - Admin overview placeholder page showing `Coming soon`.
- `admin/valuation-cache/route.tsx` - global valuation cache explorer page with
  tabs for Currency, Cryptocurrency, and Security; scans cached Redis TimeSeries
  keys, shows all cached units, and displays cached history charts without live
  provider lookups or account-book context.
- `admin/valuation-provider-usage/route.tsx` - Admin-only provider usage page
  showing persisted Currencylayer, Coinlayer, and Marketstack HTTP attempts. It
  summarizes today, 7-day, and 30-day counts and lists recent calls with outcome
  and request-reason metadata.
- `admin/users.tsx` - Admin users page listing app-owned database users and
  supporting app role management and admin-triggered user deletion. Rows are
  enriched with Logto Management API identity fields when available while DB
  rows remain visible if Logto lookup fails or the Logto user is missing.
  Deletion supports missing Logto users, but rejects while Logto identity lookup
  is unavailable.
- `user-settings.tsx` - isolated user settings page for editing Logto-backed
  name/avatar URL and independent display language and regional format
  preferences. Local preferences remain editable if the profile is unavailable.
  It accepts a safe `returnTo` search parameter so the page can link back to
  either the Admin UI or the originating account-book UI.
- `$accountBookId/settings/members.tsx` redirects to `/settings#members` in the
  same book. The book layout loads the current role independently of cached
  switcher options. Joining, leaving, or seeing a missing book clears those
  options.
- `invitation.tsx` accepts a token from the URL fragment. Opening the link
  cannot consume it. For sign-in, the browser saves the token in tab-local
  session storage and the pending server session records a fixed return to
  `/invitation`. The callback accepts no arbitrary destination. Explicit
  acceptance opens the shared book even on the user's first sign-in.
- `user/delete.tsx` - canonical self-service user deletion route at
  `/user/delete`. The UI calls the identity a "Cashfolio account" and previews
  affected books. Configure Logto Account Center with `/user/delete`; POST
  submits deletion and redirects to `/user/delete?deleted=1` after success. See
  [terminology](ui/copy-and-formatting.md#identity-and-financial-account-terminology)
  and
  [deletion behavior](server/authentication-and-users.md#auth-and-authorization).
  `UserDeletePageView` renders the affected-book preview, empty lists, and
  deleted success state from typed props. The route retains search parsing,
  preview loading, and POST handling. The success query skips authenticated
  preview loading; deletion remains a native POST form.
- `api/logto/$action.tsx` - auth endpoints: `GET /api/logto/sign-in`,
  `GET /api/logto/callback`, `GET /api/logto/sign-up`,
  `POST /api/logto/sign-out`
- `$accountBookId/route.tsx` - shared account-book shell route using Mantine
  `AppShell` with a mobile-only header toggle.
  - Groups Dashboard, Accounts, Transactions and History under the book
    switcher. Categories and Asset Classes form a second group above Settings in
    the expanded sidebar, collapsed rail and mobile menu.
  - Places Tools above the footer divider. Below it, users with the `ADMIN` role
    see an Admin link to `/admin` above the user menu. The sidebar scrolls when
    its contents exceed the available height.
  - Uses the theme `sm` breakpoint as the shared source of truth for both navbar
    collapse and header visibility.
  - Supports a desktop sidebar rail mode that keeps icon navigation visible,
    defaults to the expanded sidebar, and persists the global user preference in
    `localStorage`.
  - Keeps `Accounts` highlighted for `/accounts` and loaded asset/liability
    ledgers. Income and expense ledgers highlight Categories. Unresolved and
    system ledgers leave the sidebar unselected. Nested gain/loss reconciliation
    remains under Dashboard.
  - Ledger entry links capture their immediate source URL, label, and history
    index in typed router history state. Category and system ledgers show a
    compact return link for drilldowns. When the source is Categories, the
    sidebar link serves this purpose. It opens the displayed category's tab and
    preserves Show Archived. Archived ledgers always enable Show Archived on
    that link. Direct visits have no inferred return destination. The source
    URL, including search and fragment, survives reload, Back/Forward, period
    changes, transaction highlighting and switching categories by title. Return
    navigation traverses to the source history index when available, otherwise
    replaces the current entry with the validated same-book URL.
  - Loads account-book switcher options and current user profile claims at shell
    level. The footer keeps account-book actions in the account-book menu and
    sign-out in the user menu. The shared user menu links to isolated
    `/user-settings` with the current URL as `returnTo`.
- `$accountBookId/index.tsx` - index redirect route that forwards to
  `$accountBookId/dashboard` when opening or switching books. Initial setup
  still opens Accounts after book creation.
- `$accountBookId/accounts/route.tsx` - accounts page with one balance-account
  hierarchy containing active and archived accounts and groups. There are no
  separate Assets/Liabilities tabs or archived view. Accounts URLs canonicalize
  to `tab=BALANCE&mode=active`, including legacy Asset/Liability and
  archived-mode links, with replacement navigation. Legacy Income/Expense tab
  links redirect to Categories, preserving their tab, mapping archived mode to
  `showArchived=true`, and replacing the history entry.
  - Optional `organize=true` opens Account Structure organization. Normal mode
    omits it. Asset Class grouping removes it with replacement navigation;
    legacy Accounts normalization preserves valid requests, but category
    redirects do not carry it into Categories.
  - Organize pushes one entry immediately, before hierarchy loading. Back
    cancels loading or exits; Forward, reload, and direct links start fresh
    organizer sessions. Entry failures keep the requested URL; retry does not
    push another entry. `organize` is not a financial loader dependency or page
    key, so the mounted financial grid retains its state.
  - Done traverses back only to the adjacent normal Accounts origin recorded in
    history state for the same book and URL. Missing or invalid origin state
    uses replacement navigation to normal Accounts. Moves add no history
    entries. Selection, archived visibility, expansion, and dialogs remain
    session-local and clear on exit. Back/Forward never undo or replay a move.
  - During move, archive, unarchive, delete, and recovery requests, a
    route-scoped blocker queues one navigation attempt and continues after the
    request settles. Rejected repeated Back/Forward attempts first restore the
    original entry; retain and replay the first traversal after restoration.
    Settled sessions do not prompt about unsaved changes.
  - The loader fetches the unified balance-account hierarchy. The shared
    account-management loader fetches only the selected category subtype for
    Income or Expenses tabs.
- `$accountBookId/transactions/route.tsx` - transactions page showing one master
  row per transaction, with AG Grid Master Detail expansion for the underlying
  booking rows. The explicit period filter includes a full transaction when any
  of its bookings intersects the selected period.
- `$accountBookId/settings/index.tsx` shows Account Book Settings. General and
  Members share one scrollable page. The Members section loads independently and
  can retry without resetting the General draft. Owners can delete the book
  below Members using the saved name and viewer count. Successful deletion
  clears the book options cache and returns to `/`.
- Old `/settings/categories` and `/settings/classifications` links redirect to
  `/categories` and `/asset-classes` in the same book with replacement
  navigation.
- `$accountBookId/categories/route.tsx` - Income/Expenses category and
  category-group management, including nested groups, ordering, and optional
  archived items within the grid. Its typed `showArchived` search boolean
  defaults to false and is preserved across Income/Expenses tabs. Legacy
  category `mode` parameters normalize to the new visibility state; a valid
  explicit boolean takes precedence. The page and document title are Categories.
  Reuses account-management editor metadata and the shared hierarchy grid. The
  General form is not mounted on this route. Category ledgers retain their
  existing URLs and remain directly accessible from transactions and reports.
- Legacy `/$accountBookId/report` links redirect to `/$accountBookId/dashboard`.
  Gain/loss links retain the account, and both routes keep explicit periods. An
  omitted period on an old link means **Last Month**. Dashboard links now
  include `?period=last-month` for that choice.
- `$accountBookId/dashboard/route.tsx` - period layout route with shared period
  search validation and loader data used by nested report pages
- `$accountBookId/dashboard/index.tsx` - Dashboard overview page with Flow of
  Funds, contribution, allocation, and gains/losses breakdown cards. **Group
  Accounts By** in the [Dashboard header](ui/reporting.md#dashboard-header)
  switches Assets, Liabilities, Gain/Loss and financial accounts in both Flow of
  Funds views together between Account Structure (default) and Asset Class.
  Grouping and independent drill paths are stored per book in session storage.
  Expenses and Income retain their category structure.
  - Reports, Transactions and eligible ledgers share
    [Quick Picks and free selection](ui/reporting.md#period-selection). Only a
    Quick Pick, Apply or a navigation arrow changes the URL. Each arrow moves by
    one full range. For example, Previous takes `12m-2026-06` to `12m-2025-06`.
    Dashboard defaults to **Last 12 Months**, ending with the last completed UTC
    month.
  - Custom links use `months_YYYY-MM-DD_YYYY-MM-DD` or
    `years_YYYY-MM-DD_YYYY-MM-DD`. Both dates are inclusive. The prefix
    preserves the picker mode. Reports clip to book opening and yesterday UTC.
    Dashboard details pin the resolved dates, including partial months and
    years. Direct booking filters include today and scheduled bookings.
  - Year defaults to **Total**. **12 Months** defaults to **Monthly Average**
    when available. Each remembers its own **Show As** choice per book in the
    tab. A saved **Monthly Average** applies only when the effective UTC range
    consists of at least two whole months. A partial opening or closing month
    keeps Total, including all its bookings. The preference resumes on the next
    eligible range. Only `period` enters the URL. Details pin the year or
    rolling end month and show actual amounts.
  - Wait for session restoration before requesting comparisons or earlier
    months. Single-period comparisons work in either average unit. Preserve the
    Historical Average preference and comparison-only paths while it is
    unavailable. Keep History on actuals.
  - The Income and Expenses tables show an average next to **Amount** for
    categories, groups and the pinned total. Month reports show **Trailing
    Monthly Average** over up to 12 complete UTC months through the report end,
    including zero months. The header tooltip gives the range and count.
  - Year and **12 Months** reports show **Average (3 Years)** or **Average (2
    Years)** using the same prior periods as Yearly History. Year-to-date
    comparisons match the cutoff in each prior year. Rolling comparisons use
    consecutive 12-month windows. Only fully covered prior periods count,
    including those with zero activity. The table header tooltip lists each date
    range. The table shows **—** for fewer than two prior periods or, on Month
    reports, no complete months. Categories active only in the comparison
    periods remain visible with zero in **Amount**, even when the selected
    period is empty. With comparisons off, bars show only selected-period
    categories. The table uses the full selected-period hierarchy, including
    amounts that the chart hides, and the pinned Amount comes from the report
    summary.
  - At each drill level, Income and Expenses show one bar per category. When
    **Compare With** is active, a vertical marker shows the selected comparison.
    The scale includes markers beyond the bars. The tooltip adds the comparison
    amount and signed change to Amount and Share, including a percentage for
    positive baselines. Unavailable comparisons and **No Comparison** have no
    markers.
  - Opening the table or selecting a shared yearly average loads income and
    expense averages together, independently of History. The server reads income
    and expense bookings for the comparison periods, converts at booking dates
    and rounds each period's category, group and book total before averaging.
    Switching views reuses the result. The client checks the book revision,
    reference currency and report dates. Existing amounts remain available if
    the request fails. If conversion rates are missing, the affected breakdown
    shows a warning. Averages use the available conversions, as in History. For
    categories and groups, **Amount** and the average each show **—** when their
    own date range has activity but no usable conversion. A range with no
    activity contributes zero.
  - **Compare With** defaults to **No Comparison**, which hides summary and
    category changes. The tab remembers the choice for each book. **Previous
    Period** and **Same Period Last Year** follow the report as it moves.
    **Select Another Period** stores the complete calendar span, including its
    unit, in session storage. Keep it fixed and pause it when the unit or count
    changes or the comparison no longer starts earlier. Reapply the current
    report's elapsed cutoff when compatible. The History card keeps its own
    controls and figures. Income and Expenses keep their own averages.
  - Income and Expenses use the same flow windows and change rules as their
    summary cards. A single comparison request covers both category trees. Year
    and **12 Months** reports reuse the existing yearly average for **Historical
    Average**. Category and group IDs match across windows. The server excludes
    days outside each elapsed period before converting bookings, then rounds
    each category, group and book total per period. A missing category counts as
    zero. Unavailable valuations show **—** and suppress changes, even if the
    summary has a numeric total. Partial conversions show the available amounts
    with a warning.
  - Tables retain the existing order and show both amounts alongside **Change**
    and any separate monthly or yearly average. Sorting **Change** ranks
    siblings by the size of the monetary change. The pinned total stays
    independent of expanded rows. Double-clicking a single-period comparison
    cell opens the category ledger for exactly the displayed dates. Use a
    calendar range such as `months_2026-02-01_2026-02-17` for a partial month.
    Historical averages have no ledger target.
  - The six flow cards compare totals with the chosen period or the **Historical
    Average** of up to three earlier years or rolling windows, or 12 earlier
    months. Averages require at least two fully covered windows and include zero
    activity. Averages exclude the report itself. Completed months compare
    through month end. Months in progress match the report's cutoff day, capped
    at each earlier month's last day. Years and rolling windows follow the
    Yearly History rules below.
  - Net Worth, Assets and Liabilities use the comparison closing date.
    Historical Average uses the most recent prior closing date. The closing date
    can fall in a partial opening period. Cards show the signed change and, for
    a positive baseline, its percentage. Savings Rate stays separate. A dash and
    a shared explanation indicate insufficient history. If a baseline skipped
    valuations, a shared warning explains that changes use available values. A
    failed request offers Retry. A report mismatch offers Reload Dashboard.
  - Month, Year and **12 Months** reports show a History card below the summary.
    The searchable **Metric** selector starts on Total Return. Expenses, Income,
    Cash Flow, Gain/Loss and Net Worth offer the same scopes as standalone
    History. Changing periods keeps an available scope. Otherwise a notice
    explains the return to the metric total. Summary cards always show book
    totals and clicking one resets the selection to that metric's total. The
    selector shows the selected name. Chart tooltips and the accessible name of
    the summary group include the full path.
  - **Last Month**, **Month to Date** and individual calendar months show
    monthly History only. Highlight the selected month after up to 11 earlier
    months, starting no earlier than the opening month. Show the selected
    month's total or closing balance. Label partial months with the dates
    covered, starting at book opening if later than the first of the month and
    ending at yesterday UTC for a month in progress. A category active only in
    earlier visible months remains selectable and has zero activity in the
    selected month. **Compare With** leaves the chart and its trailing average
    unchanged.
  - Year and **12 Months** start in **Monthly**. Switching to **Yearly**
    preserves the selected metric or category and report amount. The chart
    highlights the selected period alongside up to three earlier years.
    Completed years use full calendar years. Year-to-date comparisons end on the
    same month and day in each year (February 28 for a February 29 cutoff in a
    non-leap year). **12 Months** compares consecutive 12-month windows ending
    in the same month, including the last day of each ending month. Both views
    show the empty state if the report ends before the book opens, even within
    the same month. The opening day itself is included.
  - Yearly bars show flows. The previous year and the average each show the
    signed change from that value, including a percentage for positive
    baselines. The average and its dotted line use two or three prior periods
    fully covered by the book, including zero activity. The selected period
    never counts. Balance charts compare closing values on available dates,
    including in the opening year, without an average. An unavailable previous
    value displays **—**.
  - Summary cards and **Yearly** can share one book request across all nine
    metrics for Previous Period and Historical Average. Scoped charts stay
    separate. Last year and manual selections request just one comparison
    window, independent of the chart. A monthly average uses up to 12. The
    server derives the comparison dates from the selected report. Partial months
    and years use separate snapshots with the cutoff applied before querying
    bookings and balances, bypassing full-period caches. The monthly report data
    remains the source of picker options and the selected period's closing
    balances.
  - Monthly bars show flows. The total uses Dashboard's full period, including
    refunds and partial months. **Trailing Monthly Average (Last 12 Complete
    Months)** excludes the month in progress. It uses the last 12 complete UTC
    calendar months through the report end, including months with zero activity.
    For example, a year-to-date report in mid-April uses April of the previous
    year through March. For newer books, the label shows the actual count of
    complete months. A partial opening month never counts. A dotted horizontal
    line marks this average, replacing the dashed baseline when the average is
    zero. With no complete months the average is **—** and the line is omitted.
    Balance charts show the closing balance without an average line. Zoom
    remains on the History page.
  - **Lines** offers **Rolling Average** and **Cumulative** independently on
    flow timelines with multiple points. Both start off. Year and **12 Months**
    support them in Monthly mode. Custom, fixed multi-year and lifetime reports
    use the chart's calendar unit. Single-month reports and the Yearly
    comparison switch keep their existing charts. See
    [History lines](ui/reporting.md#history-lines).
  - One request loads all nine monthly book totals and scope options for the
    visible months. When needed, a parallel request loads earlier months for the
    monthly average. These months never add bars or picker options. Switching to
    Yearly drops that request, so an error loading the monthly average cannot
    block the yearly comparison. Monthly requests the same dates for a selected
    scope. Balance charts skip the earlier months used only for flow averages,
    so failure to load those months cannot hide balances. Yearly takes scoped
    flow totals directly from the report. Switching back to a monthly total
    reuses the original data. The card checks the selection, book revision,
    reference currency, months and closing dates on every load, including Retry.
    On a mismatch it offers Reload Report and hides the chart. Month reports use
    the last validated point for scoped figures. A month in progress may need
    one extra complete month for the average. Summary comparisons use separate
    requests with their own cutoffs.
- `$accountBookId/dashboard/gains-losses/$accountId/route.tsx` - dedicated
  gain/loss reconciliation page for account drill-down (opened from Gains/Losses
  Breakdown leaf rows). Recorded-adjustment transaction links open Transactions
  with the resolved reconciliation period and transaction ID, selecting the full
  transaction even when its bookings span periods. Calculated-event and
  execution-residual links keep their existing account-ledger or virtual-account
  Transactions destinations. Browser Back restores the original explanation.
- `$accountBookId/history/route.tsx` - history page showing monthly/yearly
  metric history as a full-page chart with metric-specific rendering:
  - Flow metrics (`totalReturn`, `savings`, `cashFlow`, `income`, `expenses`,
    `gainsLosses`) render as bar + cumulative line + rolling-average line
    (legend toggles each series on/off)
    - Rolling-average window depends on mode:
      - monthly: trailing 12 periods
      - yearly: trailing 5 periods
    - History ends yesterday UTC. On the first day of a month or year the last
      completed unit keeps its rolling average and has no current-period
      shading. A book with no closed days has only its opening balance.
    - Rolling averages exclude the current period. While earlier history is
      loading or if backfill fails, History hides averages that lack a full
      window of data, even when a scope change restores `All`. Once the book's
      start is known, the first periods use the available history.
  - Balance metrics (`assets`, `liabilities`, `netWorth`) render as area charts:
    assets (green), liabilities (red), net worth sign-split (green/red)
  - The scope combobox applies to `cashFlow`, `income`, `expenses`,
    `gainsLosses`, and `netWorth`. The `Total` scope preserves the aggregate
    view; concrete scopes replace the selected metric series with that scope's
    value. Gain/Loss scopes use either Account Structure or Asset Class →
    Investment Group → Account, with explicit account metadata driving
    navigation. Current classification applies to all history periods, and an
    account scope survives reclassification.
  - When an account scope is selected, double-click a period bar or an Net Worth
    balance point to open its ledger with that exact month or year. Gain/Loss
    account scopes open the unified account reconciliation page, including
    recorded adjustments, calculated holdings and residuals. Supported synthetic
    and unattributed accounts retain their own explanations. Totals, asset
    classes, investment groups, groups, overlays, and the opening-balance point
    do not open an account. A hint appears when a destination is available.
  - Cumulative line rebases to the currently visible range for flow metrics so
    navigator/range-button/zoom interactions update the running baseline.
  - Loader fetches only the currently selected granularity (`mode` search
    param), so refresh/direct navigation loads the requested view immediately
  - Viewport controls:
    - Uses AG Charts `navigator` + `ranges` controls.
    - Uses mixed x-axis strategy in
      `src/routes/$accountBookId/history/-chart-options.ts`:
      - flow metrics use `unit-time` for discrete period buckets
      - balance metrics use continuous `time` positioned at period-end dates
        (with exact domain bounds via `nice: false`)
    - Opening a book or changing granularity selects monthly `1Y` or yearly
      `5Y`. Shorter books use `All`. Presets subtract calendar months or years
      in UTC, clamping to month-end when needed.
    - During backfill, `useDefaultHistoryChartRange` sets the visible dates
      through the chart state API while the range buttons are disabled. Setting
      the dates alone does not select a button. Once the full chart is ready,
      the hook activates the built-in preset and verifies the highlighted button
      and both visible dates after the chart updates.
    - History recreates the AG Charts instance when the date-axis type or the
      bar chart's time unit changes, so the navigator uses the new axis. History
      reapplies the selected preset or the original custom dates. Manual
      navigator adjustments leave presets unselected. Flow charts show the
      months or years containing the endpoints, including a single bar when both
      dates fall in the same period. Returning to the same set of bars restores
      the original navigator positions. Balance charts retain exact custom dates
      or show the entire periods selected on a flow chart. When the book starts
      mid-period, its first bar spans the opening balance through the first
      period's closing balance. If the selected period has only one day of data,
      the preceding close supplies the start of the balance range.
  - Period overview + history share a non-valuation Redis base-data cache with
    deployment-scoped namespacing via `PERIOD_BASE_CACHE_ENV`.
- `$accountBookId/$accountId/route.tsx` - ledger layout route (loads ledger data
  and provides shared search params for child routes)
- `$accountBookId/$accountId/index.tsx` - ledger page for a single account
- Route-local helper files live inside the owning route folder and either have a
  `-` prefix or live beneath a `-`-prefixed private folder so TanStack Router
  ignores them. Files inside an ignored folder do not need their own prefix.
  Tests and stories are colocated with their implementation. For example:
  - ledger route modules:
    - `$accountBookId/$accountId/-ledger/page-loader.ts`
    - `$accountBookId/$accountId/-ledger/page-controller.ts`
    - `$accountBookId/$accountId/-ledger/page-account-options.ts`
    - `$accountBookId/$accountId/-ledger/page-edit-flow.ts`
    - `$accountBookId/$accountId/-ledger/page-transaction-utils.ts`
    - `$accountBookId/$accountId/-ledger/page-columns.tsx`
    - `page-view.tsx` composes the ledger layout; `page-view.types.ts` composes
      page contracts. `transaction-dialog.types.ts` owns narrow create/edit
      dialog contracts and payload types, with compatibility type re-exports
      from the page contracts and view.
    - Account, transaction creation, transaction editing, and rebook/delete
      dialogs have separate renderers that preserve submission-dismissal guards.
      `use-ledger-account-actions.ts` owns account dialogs, eligibility,
      unarchive recovery and return navigation after deletion. It delegates
      writes to `account-mutation-actions.ts`.
    - `use-transaction-workflow.ts` uses one reducer for create, copy, edit,
      rebook and delete. Opening a new dialog supersedes pending transaction
      loads, including when the user chooses a bulk or account dialog. Bulk
      selection stays in the shared bulk action hook.
    - The ledger and transactions page use `src/hooks/use-rebook-targets.ts` for
      single bookings. Both that hook and bulk rebooking use
      `src/shared/transactions/rebook-targets.ts` to check unit completeness and
      filter compatible destinations for every selected booking.
    - `transaction-flow-builders.ts` preserves the original edit version when
      converting simple drafts to split. `transaction-workflow-presentation.ts`
      adapts reducer state to dialog props. Account and book scope, dialog kind
      and instance ID guard callbacks. Closing keeps the editor draft or rebook
      target until its matching exit. Delete clears its target on close.
    - Ledger stories share a small harness backed by fixture data, dialog-state
      helpers, and the existing explicit-period filter with fixed story bounds.
  - statement-import modules:
    - `$accountBookId/$accountId/-statement-import/index.ts` preserves the
      feature's parsing and draft facade exports.
    - `$accountBookId/$accountId/-statement-import/parser/` owns CSV parsing,
      normalization, and validation.
    - `$accountBookId/$accountId/-statement-import/draft/` owns draft creation,
      editing, status, account options, matching, and dirty-state helpers.
    - Page controllers, state, balance and inclusion helpers, and UI components
      live directly in `$accountBookId/$accountId/-statement-import/`.
    - The account route directory keeps only `route.tsx`, `index.tsx`, and
      `import-statement.tsx` as route entry files alongside these private
      folders.
  - Dashboard overview modules
    - `$accountBookId/dashboard/-page-view.tsx` composes the header, summary,
      analysis and Flow of Funds card.
    - `$accountBookId/dashboard/-history/use-history-view.ts` coordinates chart
      requests and book comparisons. `-summary-comparisons.ts` selects the
      baseline and formats changes for the summary cards.
    - `$accountBookId/dashboard/-analysis-section.tsx` owns the analysis cards
      and synchronizes their drill paths with the active hierarchies.
    - `$accountBookId/dashboard/-flow-of-funds/` owns the reconciliation, chart
      navigation, allocation, tables and transaction details.
  - period gain/loss reconciliation modules:
    - `$accountBookId/dashboard/gains-losses/$accountId/-page-view.tsx`
    - `$accountBookId/dashboard/gains-losses/$accountId/-page-view-types.ts`
    - `$accountBookId/dashboard/gains-losses/$accountId/-page-view-formatters.ts`
    - `$accountBookId/dashboard/gains-losses/$accountId/-page-view-columns.tsx`
    - `$accountBookId/dashboard/gains-losses/$accountId/-realized-event-explain-drawer.tsx`
    - `$accountBookId/dashboard/gains-losses/$accountId/-reconciliation-stat-cards.tsx`
  - history route modules:
    - `$accountBookId/history/-page-loader.ts`
    - `$accountBookId/history/-page-types.ts`
    - `$accountBookId/history/-page-navigation.ts`
    - `$accountBookId/history/-range-controls.ts`
    - `$accountBookId/history/-chart-data.ts`
    - `$accountBookId/history/-chart-options.ts`
    - `$accountBookId/history/-page-view.tsx`
- Large route-local surfaces may also use `-`-prefixed private folders. The
  Dashboard route uses `-breakdown/`, `-gains-losses/`, `-selector/`, and
  `-net-worth/` to keep URL routes separate from page internals.

### Shared Route Dependencies

Production code shared across route owners belongs outside `src/routes/`.
Route-private helpers may serve descendants within their owner's subtree; move
them to shared owners when needed elsewhere. Do not import a sibling route's
private implementation or add route-private compatibility re-exports. Keep route
registration, navigation callbacks, and invalidation wiring in the routes;
colocate tests and stories with their shared implementation. Test and story
fixtures may still use route-local helpers or shell decoration.

- Sidebar dimensions live in `src/components/layout/sidebar-dimensions.ts`: the
  expanded width is 260 and the rail width is 64. Account-book and Admin shells
  and footer menus import these constants directly.
- The user menu lives in `src/components/navigation/user-menu.tsx` and is shared
  by the account-book and Admin shells.
- Account-book options loading and browser caching belong to
  `src/components/account-book-navigation/options.ts`. `loadUserAccountBooks`
  serves the shell's switcher, sharing in-flight and completed requests in the
  browser and clearing rejected requests so later calls can retry. SSR calls
  always fetch independently. Creation and Settings use the same invalidation
  function after successful creation, update, and deletion, before their
  existing navigation or router invalidation. Creation's loader continues to
  fetch options directly from the server function.
- Dashboard and reconciliation share the pure period-search contract in
  `src/shared/reporting/report-period-search.ts`. Period constants are imported
  directly from `src/shared/reporting/period.ts`.

### Shared Account Management

Accounts and Categories both import their loader, controller, and lazy page view
directly from `src/components/account-management/`. This feature owns the
cohesive presentation and management implementation: row models, hierarchy
projections, financial-data hydration, grid lifecycle, columns, modal state,
mutations, bulk actions, and colocated tests and stories. Neither route owns the
other screen's implementation, and there are no route-private compatibility
re-exports.

Both routes import `loading/loader.ts`, `controller.ts`, and the lazy-loaded
`view.tsx` directly from that feature. Root modules compose the page; concern
folders own loading, grid presentation, dialogs, assignments, management, and
gain/loss. See
[Shared Component Organization](ui/layout-and-navigation.md#shared-component-organization)
for the ownership map. Route adapters do not duplicate these implementations.

The controller composes a data/presentation model, management actions, grid
wiring, and view-prop assembly. Organizer API construction and guarded hierarchy
editor callbacks have separate owners. Reference-balance requests, row
projections, and delayed loading visibility are independent; bulk selection is
separate from assignment targets and submission. Modal creation, editing, and
confirmation state are composed without changing their public contract. Views
use stable components for headers, organizer/grid content, editor and
confirmation dialogs, and assignment forms. Column builders separate values,
rendering, and keyboard handling while retaining live refs and memoized inputs.

Routes own search registration, redirects, loader dependencies, document heads,
navigation callbacks, ledger navigation state, and invalidation wiring. Pure
search parsing and legacy URL normalization live in
`src/shared/accounts/account-management-search.ts`; common tab definitions and
types live in `src/shared/accounts/account-tabs.ts`. The feature retains typed
navigation links and the existing shared hierarchy navigation/session helpers.
Neither the feature nor its story harness imports route-private modules.

### Search Parameters

Ledger and Transactions share `use-explicit-period-filter.ts` beside the
period-filter component in `src/components/period-filter/`. The component also
serves Dashboard and reconciliation. The hook owns picker state, period mode,
explicit selection derivation, URL normalization, stepping, picker callbacks,
and optional clearing, and returns typed `PeriodFilterAction` props. Each route
supplies its parser, clamping policy, bounds, availability, and navigation
callback; navigation preserves other search parameters and clears
`transactionId` when the period changes.

Ledger remains unfiltered by default and offers Clear Filter on eligible
accounts. It clamps explicit URLs to account-book bounds while allowing
account-specific picker/navigation minimums, so empty periods before the first
account booking remain selected. Transactions defaults to the loader's current
month without adding an implicit period to the URL and does not offer clearing.
The routes retain their different clamping algorithms. Only explicitly supplied
out-of-range URL periods are normalized. Dashboard and History keep their
existing controllers.

- Routes use `validateSearch` to define typed, validated search parameters
- `$accountBookId/accounts/route.tsx` uses:
  - Canonical `tab=BALANCE&mode=active` for the unified Accounts hierarchy;
    these parameters do not select separate account-type or archived views.
  - Legacy Income/Expense tab parameters redirect to Categories with the
    selected category tab and archived visibility preserved.
- `$accountBookId/$accountId/route.tsx` uses:
  - `transactionId?: string` to auto-scroll and highlight a booking row
  - `period?: string` for explicit period filtering on supported account types
    (asset, liability, and non-opening-balance equity)
    - Valid explicit periods clamp to account-book date bounds, preserving empty
      periods before an asset/liability account's first booking. Previous is
      disabled for periods entirely before that booking. Next advances a single
      month or year to the first selectable period.
    - If a custom range ends beyond the destination ledger's last selectable
      month or year, shift the range back to end in that unit. Keep its length
      where the book start permits. Preserve exact dates on valid Dashboard
      links. Automatic corrections replace the current history entry.
- `$accountBookId/transactions/route.tsx` uses:
  - `transactionId?: string` to auto-scroll and highlight all visible booking
    rows for a transaction
  - `period?: string` for explicit period filtering; omitted values default to
    the current month to keep the initial Transactions payload bounded
- `$accountBookId/dashboard/route.tsx` and
  `$accountBookId/dashboard/gains-losses/$accountId/route.tsx` both use
  `period?: string` with the same normalized period semantics.
  - Direct links accept `last-3-years`, `last-5-years` and `last-10-years`. A
    pin such as `5y-2025` fixes the inclusive end year. Arrows move by the full
    span. Future ends clamp to the last completed UTC year. Invalid values use
    the Last 12 Months default. Existing shorter links show actual coverage.
  - `all-time` includes the book start through yesterday UTC. A fresh tab
    defaults to Total. `all-complete-years` includes every complete calendar
    year since opening and follows the fixed spans' defaults. They retain
    distinct identities even when the dates match. Both pin the inclusive dates
    in one parameter for details, for example `all-time_2012-07-15_2026-07-14`
    and `all-complete-years_2013-01-01_2025-12-31`. Reject out-of-book or future
    bounds before reading bookings. The overview supplies `multiYear.lifetime`,
    `pin`, the annual point count, `partialYears` and the whole-month count.
  - **Show As** is a tab preference per book and requested span. Moving and
    pinned links for the same span share it. Only `period` goes into search. A
    fresh tab on a complete-year preset defaults to Annual Average for two or
    more complete years. One year defaults to Total and also supports Monthly
    Average. An ineligible preference is retained for the next eligible range.
    With no complete years, span choices are hidden and direct links show **No
    complete years yet**. Switching units preserves grouping, expansion, drill
    paths and History scope. Returning to Month or a shorter report in Total
    restores the comparison preference.
  - The fixed-span overview returns `multiYear.requestedYears`, `yearCount` and
    `monthCount` alongside the effective dates. The first eligible January 1 is
    on or after the book start, regardless of booking activity. Zero years means
    an empty range and a null date label. Fixed spans support a single
    comparison window and skip the trailing monthly average and monthly History
    requests. Their [annual History card](server/reporting.md#annual-history)
    shows the actual years and uses the selected scope's overview average for
    flows.
  - Fixed multi-year links to the ledger, gain/loss explanation and Transactions
    pin the requested span and resolved end year. Flow of Funds uses the same
    pin when loading transaction details. **Period Totals** shows the actual
    years. Amounts and events stay in full. For a book opened July 15, 2023,
    `5y-2025` selects January 1, 2024 through December 31, 2025 even after a
    year change. Filters and post-edit navigation use the booking query's book
    start and UTC day, even across midnight or for a category first used
    in 2025. A balance account's first booking limits the end years offered for
    navigation without trimming a linked range. Transactions outside the range
    open in their booking month. The net worth baseline uses the opening balance
    when the range starts at book opening, independently of Compare With.
  - `12m-YYYY-MM` pins the ending month. For example, `12m-2026-06` covers July
    2025 through June 2026 for a book with enough history.
  - Dashboard links to reconciliation, ledgers and Transactions pin the ending
    month. The rolling filter uses the book's start date even for an account
    whose first booking came later. The last eligible month is the previous UTC
    month, even if there are future bookings. Ledger and Transactions enforce
    these bounds before querying bookings, including on direct links.
- `$accountBookId/history/route.tsx` uses:
  - The single searchable View tree combines metric and scope selection. Each
    metric root selects its total; descendants select that metric and group,
    account, or Gain/Loss hierarchy node together. Tree values are namespaced by
    metric, while URL parameters retain the existing metric and scope format.
    Selecting a root clears its saved scope and preserves other metrics’ scopes.
    The View selector is disabled while router navigation is pending, including
    scope normalization and back/forward navigation, so a late committed
    selection cannot overwrite the next search query. It becomes available again
    when navigation settles.
  - `mode?: "month" | "year"` to select the history granularity (default:
    monthly)
  - `metric?: "totalReturn" | "savings" | "cashFlow" | "income" | "expenses" | "gainsLosses" | "assets" | "liabilities" | "netWorth"`
    to select the history metric (default: `totalReturn`)
  - `cashFlowScope?`, `incomeScope?`, `expenseScope?`, and `netWorthScope?` use
    `total`, `group:<id>`, or `account:<id>` for scoped history metrics.
    `gainLossScope?` uses `total` or Period Gain/Loss hierarchy node IDs:
    `group:<id>` / `account:<id>` for Account Structure and
    `asset-class:EQUITIES`, `asset-class:unclassified`, or
    `gain-loss-account:<accountId>` for Asset Class. The View selector nests
    them under By Account Structure and By Asset Class navigation-only headings;
    headings are never URL scopes. Selecting Gain/Loss itself shows the total.
    Legacy `explicit-account:` and `unit-account:` leaves translate to a
    combined account scope when their complete identity is known. If another
    metric is active, History preserves the saved link through backfill and
    replaces it with the canonical account scope once all options are available.
    Old valuation-type/unit scopes and unknown selections fall back to Total.
    The loader normalizes scope before calculating scoped metrics and choosing
    derived cache keys; the route writes the valid selection back to the URL.
    Obsolete report drill paths are clamped, and G/L expanded-group storage uses
    a new version.

### Global Navigation Progress

- Global top loading bar is rendered in `src/routes/__root.tsx` via
  `NavigationLoadingBar`
- Implementation lives in `src/components/navigation/navigation-loading-bar.tsx`
  and uses `@mantine/nprogress` + `useRouterState`. The root also installs
  `GlobalLoadingProvider`, which coordinates all progress registrations.
- Router progress tracks URL transitions (loading while `state.location.href`
  differs from the last settled URL), including same-route search-param
  navigations (for example, period preset switching)
- Router progress intentionally excludes same-URL refetches triggered via
  `router.invalidate()` after mutations. Pages with client-side loading can
  explicitly register that work with `useGlobalLoading(active)` from
  `src/components/navigation/global-loading.tsx`.
- Registered client tasks and router transitions share one indicator, with a 120
  ms start delay. It completes only after every registration is released;
  completion waits one frame to allow a destination's client task to take over.
  Hook cleanup releases work on completion, failure, cancellation, or unmount.
- History keeps one global progress registration from the start of each load
  through the last background batch, including retries, URL scope normalization,
  and refreshes after invalidation. It publishes the recent chart after 24
  monthly or 10 yearly points (or the complete shorter book), covering the
  default range and rolling-average lookback. It then loads earlier batches
  automatically with a muted “Loading earlier history…” status. Selection
  controls are usable once recent data is ready; range buttons stay disabled and
  the navigator stays hidden until all history arrives. Chart state preserves
  the visible dates and legend choices while older points are prepended. The
  selected range persists across redraws and metric changes within a book and
  granularity. **All** selects the full data domain.
- Aggregate metric changes reuse the active dataset. Concrete scope,
  granularity, locale and router invalidation start a new visit. The visit can
  reuse a completed dataset after server validation. Explicit retries bypass the
  tab's [History cache](server/caching.md). Inactive saved scopes are retained
  until the complete option set is available; an undiscovered active scope
  delays publication. Batches never mix book revisions. Opening balances appear
  only with the oldest batch.
- Initial loading retains the heading; foreground refreshes retain the previous
  chart with disabled selection controls. Background failures retain the recent
  chart and keep historical navigation unavailable. **Retry History** starts the
  failed selection fresh; **Restore Previous View** appears when selections
  differ and restores the last successful mode, metric, and scopes through
  replacement navigation and a fresh load that bypasses browser reuse. No local
  spinner or batch counts are displayed.

### Loader Pattern

- Use `Promise.all()` to fetch multiple server functions in parallel within
  loaders

### Ledger Page Snapshot

The
[route loader](../src/routes/$accountBookId/$accountId/-ledger/page-loader.ts)
calls `getLedgerPageData` with book ID, account ID and an optional explicit
period. The server validates these fields, checks book access once for either
role and starts the read budget. Account type, status and currency come from the
database. The opening balances ledger ignores period filters.

The [snapshot reader](../src/server/ledger/page-snapshot.server.ts) uses one
read-only `RepeatableRead` transaction and a single UTC day for the header,
account list and hierarchy, editor and navigation inputs, action availability,
period bounds, first booking, carry-forward, bookings and recorded Gain/Loss
eligibility. Recorded adjustments run from book start through the earlier of
today and the resolved period end, including the closed-month limit for rolling
links. Supply the transaction client or captured metadata to each reader. The
[presentation step](../src/server/ledger/presentation.server.ts) builds
selectors from those inputs and converts equity values only after commit. The
separate Gain/Loss summary and details still load on demand. Transactions
continues to use `getLedgerPeriodBounds` without an account ID.

### Asset Classes

`/$accountBookId/asset-classes` loads the Asset Class tree and direct assignment
counts. The page heading, sidebar and document title use Asset Classes. The book
layout loads node-only class metadata through `getAssetClassNodes` and supplies
a refreshable provider to account editors, bulk assignment, Accounts columns,
and ledger badges. Assignment counts are loaded only by the Asset Classes page.
Mutation recovery refreshes node choices alongside page constraints without
remounting drafts. Router invalidation refreshes these choices after taxonomy
changes. Gain/loss Dashboard drill paths and History scopes retain stable class
IDs when nodes move or are renamed. Dashboard drill paths fall back to the
deepest surviving saved ancestor, rebuilding its current path after reparenting;
only paths with no surviving ancestor reset to the root. Invalid History scopes
fall back to Total. Asset/liability allocation retains the Account Structure /
Asset Class grouping lens; the latter uses the current class hierarchy and
sibling order.

### Hierarchy Editor Navigation

Account List retains optional `organize=true`, its entry/exit history markers,
and normal-grid state preservation. Categories and Asset Classes are always
hierarchy editors; old Settings URLs containing `organize` normalize with
replacement navigation, preserving category tab and archived visibility. There
is no mode entry, exit, or Done history state on these pages.

Categories scope snapshots and moves to the selected Income or Expenses tab.
Show Archived is URL-backed, defaults false, and is preserved across tabs and
reloads. It changes visibility without reloading the structural snapshot or
replacing the grid. Tab changes clear selection/dialogs and load the new scoped
hierarchy. Asset Classes has no archived visibility state.

All hierarchy pages reuse the pending-navigation queue for movement, creation,
editing, lifecycle actions, and recovery. Navigation continues after requests
settle. Settled sessions add no unsaved-changes prompt.
