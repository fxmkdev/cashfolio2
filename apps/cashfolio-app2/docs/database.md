# Database & Prisma

Scope: This document describes `apps/cashfolio-app2`. Unless noted otherwise,
paths are relative to that app directory.

- **Prisma 7** with PostgreSQL, schema at `prisma/schema.prisma`
- Generated client output: `src/.prisma-client/`
- Prisma client singleton in `src/prisma.server.ts` — uses `PrismaPg` adapter
  for connection pooling; stores in `global.__db__` in development to avoid
  connection exhaustion during hot reload
- Runtime bootstrap adds `connect_timeout=20` to `DATABASE_URL` when the query
  param is missing (without overriding an explicit value)
- In production, `src/prisma.server.ts` awaits an initial Prisma `$connect()`
  during module initialization so app startup fails before serving traffic when
  the database is unreachable
- Custom Prisma configuration in `prisma.config.ts` at the app root
- Prisma configuration and the workspace CLI call dotenv's `config()` explicitly
  to load `.env` from the current working directory. Existing process
  environment variables take precedence over values in `.env`.
- `prisma generate` works without `DATABASE_URL`; `prisma.config.ts` allows a
  missing URL for generate, while non-generate Prisma commands require
  `DATABASE_URL` via strict env validation
- Fly deploys run migrations through
  `scripts/prisma-migrate-deploy-with-retry.sh`, which retries likely transient
  `P1001` reachability failures with backoff and fails fast for clearly
  non-transient host/DNS resolution errors
- The database owns system-managed Gain/Loss account seeding for new books via
  the `AccountBook_ensure_gain_loss_account` trigger. Application account-book
  creation should create the `AccountBook` and user link only; the trigger
  creates the one system-managed `Gain/Loss` equity account.
- The database also owns `AccountBook.periodCacheRevision` (UUID). Statement
  triggers on Account, AccountGroup, Transaction, and Booking refresh each
  affected book once per statement; updates that reassign rows refresh both
  books. A row trigger refreshes the revision for reference currency/start date
  edits. Revisions roll back with failed writes and do not change `updatedAt`.
  Report cache readers query the revision before using Redis, so invalidation
  remains correct when Redis cleanup fails. These triggers require ordinary
  UPDATE permission on AccountBook and serialize revision updates per book.
- `AccountBook.historyCacheVersions` stores the base revision and up to 256
  monthly boundaries for History. Booking triggers lock each affected book in
  stable order before reading the remaining legs of both old and new
  transactions. They keep boundaries before the earliest affected UTC month and
  replace the rest with a fresh revision at that month. Transaction headers
  alone preserve these versions. Cascading deletes fire the booking triggers.
  Structural edits, manual revision bumps, unsupported dates and an overflow
  reset the map. An empty map uses the current book revision for every point.
- Revision triggers acquire the book row after child writes, so concurrent
  multi-statement mutations can form a book/child lock cycle. Application
  account/transaction mutations, settings updates, and book/user deletion retry
  rolled-back database conflicts with `withDatabaseConflictRetry`: at most three
  attempts, with 100 ms and 200 ms delays. It recognizes Prisma P2034 and P2010
  carrying PostgreSQL 40P01; other failures and the final conflict propagate.
  Each attempt recreates its transactions and queries. Authorization and
  external effects stay outside retries; the staging seed retains its own
  existing retry workflow.

## Models

**Core accounting models** (all use composite keys — see below):

- `AccountBook` — top-level container with required `startDate`
- `AccountGroup` — hierarchical via self-referencing `parentGroupId`; has
  `type`, `equityAccountSubtype`, `isActive`, `sortOrder`
- `Account` — belongs to a group; has `type`, `equityAccountSubtype`,
  `isActive`, `unit`, `currency`, `cryptocurrency`, `symbol`, `tradeCurrency`,
  `sortOrder`, `trackingMethod`. The [Prisma schema](../prisma/schema.prisma)
  links balance accounts to asset classes through `AccountClassification`. The
  [migration tests](../src/server/classification-migration.integration.ts) cover
  active and archived assignments. Tracking method defaults to
  `INDIVIDUAL_UNITS` for new and existing accounts; `TOTAL_PORTFOLIO_VALUE` is
  permitted only for currency balance accounts, enforced by a database CHECK. It
  is editable reporting metadata and does not change valuation or FIFO. The
  `Account_category_unitless_check` constraint requires all five unit fields to
  be null on Income and Expense categories, including archived categories. The
  migration clears legacy values on those accounts. Each booking keeps its own
  unit, currency and amount.
- `Transaction` — has `description`; contains one or more `Booking` rows
- `Booking` — has `date`, `description`, `value` (Decimal), `unit`, `currency`,
  `cryptocurrency`, `symbol`, `tradeCurrency`, `sortOrder`; links to both
  `Account` and `Transaction`. Booking display order within a transaction uses
  `sortOrder` first, then `id` for deterministic fallback.

**Auth / multi-tenancy models:**

- `User` — identified by `externalId`, with independent regional format
  (`locale`) and display language (`language`), `accountBookLinks`, roles and
  timestamps. The database default `en` covers existing users and older app
  instances during deployment. A
  [signup in browser mode](deployment.md#display-language) explicitly stores
  `NULL`. Subsequent sign-ins preserve both preferences.
- `UserAccountBookLink` associates a user and a book by the composite key
  `(userId, accountBookId)`. Its role applies only to this book. A partial
  unique index allows at most one `OWNER`. Deferred constraints check that a
  book still has an Owner at commit after creation or removal of an Owner link.
  Create the book and its Owner together. The link for a recipient records the
  invited address for display. A later change of primary email stays private.
- `AccountBookInvitation` stores one pending link per book and normalized email
  address. The database holds the token digest and expiry. Acceptance removes
  the row and adds a `VIEWER` in one transaction. Book deletion cascades to
  invitations and memberships. On each successful sign-in, an indexed cleanup
  removes up to 100 expired invitations, oldest first. It skips locked rows and
  runs even when invitations are disabled. See the
  [migration and rollout steps](deployment.md#account-book-sharing).
- `AuthSession` — a SHA-256 bearer-token hash, encrypted Logto storage, absolute
  and idle expiry timestamps, and an optional owning user. Anonymous OIDC state
  expires after ten minutes. Authenticated sessions expire after fourteen days
  or twenty-four hours of inactivity. Deleting the user cascades to all
  sessions. The cookie bearer and unencrypted provider credentials are never
  stored in database rows. Expired rows are removed in batches of at most 100
  when a new session is created; indexed expiry checks deny access independently
  of cleanup.
- `AuthSubjectRevocation` — permanent SHA-256 subject hashes and revocation
  timestamps, independent of `User` and its session cascade. Deletion
  reservation writes the marker atomically with `deletionPending`, including for
  Logto-only identities. The migration backfills existing pending deletions.
  Markers survive cleanup and retries; they are not automatically expired or
  removed by user deletion. No raw external ID or provider credentials are
  retained in a marker.

## Enums

- Asset classification uses `ClassificationScheme`, `ClassificationNode`, and
  `AccountClassification`. Composite keys and foreign keys isolate nodes and
  assignments by book and scheme. Each account has at most one node per scheme;
  only balance accounts may have assignments. A missing assignment means
  Unclassified, distinct from Other Assets. The fixed `AssetClass` enum and
  `Account.assetClass` column have been removed. Every book receives the
  protected `assetClass` scheme through a database initialization trigger. New
  books receive nine editable roots and fifteen children, covering cash,
  equities, fixed income, real estate, commodities, digital assets, alternative
  investments, multi-asset investments, and other assets. The defaults have two
  levels with sibling-specific ordering; parent classes remain selectable. Books
  initialized before `20261101120000_hierarchical_default_asset_classes` retain
  their original eight flat roots or their customized taxonomy. The migration
  only replaces the initialization function: it does not add nodes, change
  assignments, or invalidate caches for existing books. Staging resets recreate
  demo books using the same initialization trigger. Default IDs are stable
  uppercase keys; migrated roots retain their old enum keys as IDs, preserving
  active and archived assignments and History links. New custom nodes use CUID2
  IDs. Parent classes can also have direct assignments. Classification has no
  history; current names, hierarchy, and assignments apply to all periods.
  Classification writes participate in period cache revision triggers. Sibling
  names have a case-insensitive unique index; cycle checks run within the
  serialized account-book mutation boundary.

- `Account`, `AccountGroup` and `ClassificationNode` store optional manual
  translations in `nameTranslations`, a JSONB object keyed by display language
  (for example `{"es":"Alquiler"}`). The empty default keeps existing names
  unchanged. The required `name` is the shared fallback. The server trims
  values, removes blank translations and checks the name length for each
  language. Account and group writes check sibling names separately by kind,
  including archived entries and stored translations. See
  [shared names](translations.md#shared-names).

- `ClassificationNode.usesDefaultName` records the book's name choice. New books
  store the English names of all 24 built-in nodes with the flag set. New custom
  classes and explicit renames clear the flag, even when the chosen name matches
  a default. A move preserves the choice. Restoring a built-in name uses its
  stable ID. A restore alone keeps the current parent and position. When the
  user chooses a different parent in the same edit, the server checks the
  destination and writes both changes in one transaction. Only an explicit
  restore can undo a rename. The app also checks sibling names in all
  [enabled display languages](translations.md#asset-class-names).
- `20261227150000_asset_class_default_names` marks existing asset classes as
  defaults only when both the built-in ID and original English spelling match
  exactly. This one-time rule includes names previously changed back. It
  preserves custom names, missing nodes, older eight-root books, assignments and
  order. The migration locks `AccountBook` before `ClassificationNode` to match
  the app's write order. New book creation and edits wait during the backfill,
  which advances affected books' period cache revisions. Cached nodes must
  include the flag. Organize also versions it so restoring a name invalidates
  stale snapshots even if the text stays the same.
- **Review Defaults** compares the book with the current catalog by ID. On
  submission the server checks the reviewed hierarchy version under the book
  lock and validates the selected IDs, parents and sibling names again. It
  inserts the selected defaults in one transaction with their stable IDs,
  English seed names and `usesDefaultName` set. New siblings follow existing
  siblings in catalog order. Existing nodes and assignments for both active and
  archived accounts stay unchanged. A stale review requires a fresh selection.
- Asset class deletion uses the book's `periodCacheRevision` from the same
  snapshot as the assignment counts. Deleting and restoring a default can
  reproduce its stable ID and the entire hierarchy hash. The database advances
  the book revision on each write to classes and assignments. The server checks
  it under the book lock before reassigning any accounts. Other writes that
  advance this revision also require fresh confirmation. Moves and **Review
  Defaults** continue to use the hierarchy version.
- During a rolling deployment, the database initialization trigger seeds
  defaults for books created by either app version. The legacy rename trigger
  clears the flag when an older server changes a default's text. An unchanged
  name submitted by an older editor counts as a keep, so moving a class cannot
  turn its default into a custom name.

- `AccountType`: `BALANCE`, `EQUITY`. Balance accounts and their groups use
  `BALANCE` regardless of whether their signed balances are owned or owed.
  Income, expense, and gain/loss categories remain `Account` records, and their
  groups remain `AccountGroup` records. Opening Balances is a protected system
  account.
- `EquityAccountSubtype`: `INCOME`, `EXPENSE`, `GAIN_LOSS`, `OPENING_BALANCES`
- `Unit`: `CURRENCY`, `CRYPTOCURRENCY`, `SECURITY`
- `AccountBookRole` supports `OWNER` and `VIEWER`.
- `UserRole`: `ADMIN`

The `20261024120000_unify_balance_account_types` migration replaces both legacy
`ASSET` and `LIABILITY` values with `BALANCE` on accounts and groups, including
archived records. It preserves IDs, grouping, metadata, timestamps, and all
bookings, including existing asset classifications. The enum replacement,
recreation of the asset-class eligibility constraint and system-account partial
unique indexes, and rotation of every book's cache revision commit atomically.
Legacy cache payloads are rejected by current validators. Historical migrations
remain unchanged. The existing automatic deployment flow is supported with
accepted temporary read/write errors while old Machines are replaced; see the
[deployment and recovery guidance](deployment.md#balance-account-type-cutover).

## Composite Key Pattern

All main models use `id_accountBookId` composite keys for queries:

```ts
const query = {
  where: { id_accountBookId: { id, accountBookId } },
};
```

This ensures data isolation per account book. Foreign keys also carry
`accountBookId` (e.g. `groupId` + `accountBookId`) to enable this at the
database level.

Monetary server calculations normalize Prisma Decimal values directly into the
shared `MoneyDecimal` (40-digit precision, half-even rounding), and persist
calculated booking values as decimal strings. Transaction editors and imports
use decimal strings for the full `DECIMAL(65,30)` range. Booking sums reserve
extra digits for carries. See
[Monetary calculation boundaries](server/request-boundaries.md#monetary-calculation-boundaries)
for validation, report rounding, and cache representation.

## Pending user deletion

`User.deletionPending` defaults to false. Application deletion reserves the user
before removing their Logto identity. Pending users retain their stored roles
for diagnostics, but are excluded from active-Admin checks and cannot change
roles. A failed cleanup is resumed by retrying deletion, rather than clearing
the flag. See
[Admin membership and user deletion](server/authentication-and-users.md#admin-membership-and-user-deletion).
