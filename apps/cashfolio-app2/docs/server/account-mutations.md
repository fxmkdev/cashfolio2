# Account and Transaction Mutations

Scope: `apps/cashfolio-app2`; source paths are relative to that app.

[Server functions](../server-functions.md) ·
[Architecture and ownership](../architecture.md)

## Account Module Organization

The public `accounts.ts`, `account-books.ts`, and `account-gain-loss.ts` facades
retain their exports. Inside `src/server/accounts/`, `accounts-queries.ts`,
`accounts-mutations.ts`, and `accounts-mutation-operations.server.ts` retain
their existing boundaries. Import internal modules directly from their owners:

- `queries/`: selector metadata, unit usage, tree assembly, ledger actions,
  reference balances, and page composition, each in a focused module. Database
  tree data and the page snapshot stay in Accounts. Valuation owns conversion
  and request-local rate lookups in `src/server/valuation/`. `types.ts` owns
  server-private query inputs/state; the read-only RepeatableRead page snapshot
  supplies metadata and tree data to `page.server.ts` in one transaction. Query
  implementations that access Prisma or valuation use `.server.ts`; input
  readers, contracts, and injected pure balance calculations keep `.ts`.
- `mutations/`: account/group operations, atomic bulk lifecycle handlers,
  assignments, input validation, cash rules, and system-managed equity guards.
- `hierarchy/` loads ancestry, checks cycles and resolves action availability.
  Shared Accounts owns [group paths](../../src/shared/accounts/group-path.ts)
  and [tree eligibility](../../src/shared/accounts/account-tree-rules.ts).
- `equity/` loads bookings and resolves explicit Gain/Loss counterparts for both
  Accounts and Period from the supplied snapshot.
- `organize/`: versioned snapshots, move validation, availability, and handlers.
- `settings/`: account-book settings and deletion handlers.
- `gain-loss/`: queries, range loading, calculations, recorded adjustments,
  prefetch, and summary/basis caches.

Tests and test support stay beside their implementation. Existing facade tests
exercise the composed handlers; moving an implementation does not add a
forwarding module at its old path.

## Account Mutation Operations

Account mutations accept optional nullable `assetClassId`. Creation stores null
when omitted; updates preserve an omitted value and clear it when explicitly
null. Non-null classification is restricted to assets and liabilities, but is
independent of Unit and cash-flow eligibility. It remains editable independently
of immutable instrument identity. Statement imports preserve classification;
system-created equity accounts remain null.

`setAccountsAssetClass` accepts an account book ID, a nonempty list of account
IDs, and an explicit nullable asset-class node ID. IDs are deduplicated.
Authorization and the serialized account-book mutation boundary apply; every
target must exist in that book and be a balance account before any write. Active
and archived accounts are eligible. The transaction updates only asset class and
invalidates period base-data caches after commit. It returns the target count.
The selection toolbar submits explicit account IDs frozen when the dialog opens.
Group checkboxes select filtered descendant accounts in the grid; group IDs and
newly added group members are excluded from the submitted snapshot. There is no
group-level value or ongoing inheritance.

Asset-class IDs are validated against the account book’s protected scheme inside
the mutation transaction. Reads expose a nullable `assetClassId`; assignments
are stored separately from accounts.

`getAssetClassNodes` returns only book-scoped node metadata for the shared
selectors and labels; it does not load account assignments. The account-book
provider can refresh that metadata independently. Account list, bulk assignment,
and ledger mutation recovery refresh both page constraints and class choices
without remounting open drafts.

`getAssetClasses` returns the book-specific tree and direct active/archived
assignment counts. `saveAssetClass`, `moveAssetClassTreeItems`, and
`deleteAssetClass` use the existing same-origin, authorization, retry, and
serialized book boundaries. Deletion requires an explicit replacement ID or
null; children must be moved or deleted first. Reassignment and deletion commit
atomically. Successful mutations invalidate period caches after commit.
`getAssetClassOrganizeData` returns a coherent, versioned tree with assignment
counts and deletion eligibility. `moveAssetClassTreeItems` accepts selected
class IDs, a nullable parent, First/Last/Before/After placement, and an optional
sibling anchor. Under the book mutation lock it checks the version, book/scheme
membership, cycles, and resulting sibling names before writing parent/order
changes atomically. Complete subtrees move together; assignments remain
unchanged.

Account queries and period base-data snapshots carry classification as metadata.
Changing it uses the existing account mutation boundary, database cache revision
trigger, post-commit cleanup, and router invalidation. Base-data cache v14
includes classification assignments, the class tree, and tracking method.
Classification drives the
[Asset Class → Subclass → Investment Group → Account reporting hierarchy](reporting.md#asset-class-gainloss-reporting)
in Period overview and History; Unit and instrument identity continue to control
valuation and FIFO calculations independently of classification.

`src/server/accounts/accounts-mutation-operations.server.ts` keeps the existing
operation exports stable. Implementations live in
`src/server/accounts/mutations/`:

- `account-edit.server.ts`: account creation/update, immutable unit identity,
  and CSV configuration persistence
- `group-edit.server.ts`: group creation/update, cycle checks, and cash-flag
  propagation
- `opening-balances.server.ts`: system account lookup and opening-balance
  transaction creation, reconciliation, and removal
- `status.server.ts`: account/group archive and unarchive eligibility and writes
- `delete.server.ts`: account/group deletion checks and writes
- `asset-class.server.ts` and `tracking-method.server.ts`: bulk assignment
  operations
- `input.ts`, `cash-rules.server.ts`, and `system-managed-equity-guards.ts`:
  validation and mutation-specific rules
- `types.ts`: shared operation inputs and mutation results

## Concurrent Account-Book Mutations

Accounts, Transactions (including statement imports), bulk account lifecycle
actions, classifications and hierarchy moves use
[`runAccountBookMutation`](../../src/server/run-account-book-mutation.server.ts).
Handlers validate input first. The runner checks same origin and Owner access
once, then starts a fresh locked transaction for each attempt. Keep all
state-dependent checks inside the operation, including hierarchy versions and
import metadata. The operation returns `{ data, invalidatePeriodCache }`. Only
`data` reaches the caller.

The runner and the separate book settings and deletion handlers use
[`withAccountBookMutation`](../../src/server/account-book-mutation.server.ts).
It starts a Prisma transaction and locks the owning `AccountBook` row with
`FOR UPDATE` before reading state used by business rules. Before acquiring the
lock, it sets transaction-local PostgreSQL `lock_timeout` to 25 seconds.
PostgreSQL cancels a statement that waits that long for a lock. Prisma retains
its 30-second interactive-transaction timeout; it does not interrupt every
running database query, so it is not an unconditional wall-clock deadline. All
validation queries and writes must use the callback's transaction client,
including queries in helper modules.

PostgreSQL SQLSTATE `55P03` (including Prisma's driver-adapter representation)
becomes a plain `{ code: "account_book_busy" }` rejection only after the
transaction has rolled back. TanStack Start serializes only the message of an
`Error`, so custom error properties would lose the code. The UI translates the
code and recognizes the previous English response during a rolling deployment. A
busy-book rejection is safe to retry explicitly and is never retried
automatically.

[`withDatabaseConflictRetry`](../../src/server/database-conflict-retry.server.ts)
allows up to three attempts for rolled-back Prisma conflicts (`P2034`) or raw
query deadlocks (`P2010` with SQLSTATE `40P01`). The Accounts error mapper runs
only on the final transaction failure. A lost response can leave the commit
outcome unknown. Check the stored state before recovery and never replay an
import to find out whether it committed.

After a confirmed commit, the runner requests period cache cleanup once if the
operation flagged a change. No-op moves and empty imports skip cleanup. The
database revision remains authoritative if Redis fails. Cleanup errors stay
outside transaction error mapping and cannot trigger another write.

The transaction explicitly uses `ReadCommitted`: after waiting for a previous
writer, subsequent reads see that writer's committed changes. This protects
group cycle checks, sibling names, cash-flag inheritance, archive/unarchive
checks, opening-balance updates, and booking start-date validation. Mutations in
different books can proceed independently.

This is a cooperative application-write protocol, not a database constraint on
arbitrary SQL. New book-scoped application mutations must use the same boundary;
maintenance scripts must coordinate separately. Concurrent edits are applied in
lock order; this does not introduce optimistic edit-version conflict detection.

## Account Status Actions

The status-changing server functions used by the shared account-management
feature and `src/routes/$accountBookId/accounts/route.tsx` are implemented in
`src/server/accounts/accounts-mutations.ts` and re-exported via
`src/server/accounts.ts`:

- `archiveAccount`
- `archiveAccountGroup`
- `unarchiveAccount`
- `unarchiveAccountGroup`

The accounts route keeps archive/unarchive eligibility in loader data
(`getAccountTreeData`), but all status rules are enforced again in these server
functions.

## Hierarchy Organization

`getAccountOrganizeData` and `moveAccountTreeItems` accept an optional validated
`scope`: `balance` (default), `income`, or `expense`. Snapshots, versions,
selected items, destinations, and writes stay within that hierarchy. Category
moves cannot cross Income/Expenses or enter system-managed equity groups.
Snapshots include archived descendants and current lifecycle eligibility;
category archive rules allow nonzero balances.

`moveAccountTreeItems` checks the snapshot version and resulting hierarchy under
the serialized book mutation lock, then writes parent/order changes atomically.
Balance-account moves also apply inherited Cash Account settings; category moves
preserve financial fields. Successful structural changes invalidate period
caches. The shared organizer uses canonical move results and read-only recovery
after confirmed editor or lifecycle commits. Reorder-only APIs and dialogs have
been removed.

## Existing transaction edits

Ledger and Transactions load the draft and its version together under Repeatable
Read. The version hashes the persisted book and transaction IDs, description,
timestamps and every booking in sort order with ID as a tie-breaker. It includes
booking IDs, exact decimal amounts, dates, accounts, descriptions and all unit
fields. A rebooking changes the version even when the parent row stays
untouched. Rebooking back to **identical persisted state** restores the same
version. Replacing bookings generates new IDs. Other transactions and book cache
revisions do not affect this comparison.

Every update attempt reads again after acquiring the book lock. A deleted or
changed transaction rejects the draft before replacement. Switching to split,
refreshing choices or retrying keeps the originally loaded version. Copy any
unsaved changes before closing the editor and reopening the current transaction.
Creation, copying and opening balances in account settings are unchanged.

### Deployment and rollback

The client and server ship together with enforcement enabled. No migration or
feature flag is required. Drain old writers before directing edit traffic to the
new release, pausing edits during a rolling deployment if necessary. Old servers
ignore versions even from new clients, so a mixed writer pool cannot guarantee
protection. A new client blocks saving a draft loaded without a valid version. A
new server rejects missing or malformed versions from old tabs. Old clients may
show a generic error. Preserve the draft manually and reload the application
before reopening the transaction.

If rollback is necessary, pause edits, check the committed state of outstanding
writes and roll back the client and server together. Drain mixed instances and
reload tabs before resuming. The old release loses stale-edit protection. Keep
edits paused if that risk is unacceptable. Never automatically replay a save
with an uncertain outcome.

## Bulk Transaction Mutations

`rebookBooking` and `rebookBookings` require an active destination unless the
caller passes `allowArchivedTarget: true`. Only send that flag when the user
selected an archived destination. An active selection that becomes archived
before the write still fails under the account book lock. Rebooking never
changes archive status and may leave an archived account with a nonzero balance.

`rebookBookings` accepts
`{ accountBookId, bookingIds, targetAccountId, allowArchivedTarget? }` and
returns `{ transactionIds }` with unique affected transaction IDs.
`deleteTransactions` accepts `{ accountBookId, transactionIds }` and returns no
payload. Both validate nonempty identifier arrays and deduplicate them before
account-book mutation authorization.

All batch reads, validation, and writes use the transaction client supplied by
`withAccountBookMutation`, inside the existing conflict retry. This locks the
account-book row before reading business-rule state and serializes mutations
with other writers in the same book. Bulk operations do not open nested
transactions. Every requested item must belong to the account book and still
exist. Any invalid item aborts the whole batch. Rebooking preserves existing
opening-balance, account/unit/sign/date restrictions and validates Gain/Loss
against the final proposed accounts for every affected transaction. Deletion
removes complete transactions with cascading bookings. Period-cache cleanup runs
once after commit; database cache-revision triggers participate in the same
transaction. Single-item APIs remain unchanged.

## Unified account management queries

Account-page responses load account/group metadata once inside a read-only
RepeatableRead snapshot. Balance aggregates and booking counts use the same
explicit `AccountReadClient`; selector options, archived constraints, unit
usage, and child-action availability are projected from that shared metadata.
Page assembly runs after the transaction closes. External valuation must remain
outside the database transaction. Standalone query endpoints retain their
existing filters and response contracts.

Tree, page-data, reference-balance, and account gain/loss summary queries accept
the persisted `BALANCE` type directly for both accounts and groups, excluding
categories and system accounts. Balance-group ancestry and G/L aggregation span
all balance accounts. Creation and updates use the same persisted type. Mutation
inputs reject obsolete `ASSET`/`LIABILITY` values; clients loaded before the
cutover must reload. Legacy account-page URLs and browser expansion preferences
remain supported only at their existing presentation boundaries.

Account/group mutations validate parent ownership, balance/category
compatibility, category subtype, active status, and group cycles before saving.
Cash eligibility is based on the explicit flag and currency unit rather than the
balance sign; cash-flow calculation includes marked balance accounts and
excludes pure cash-to-cash transfers. Existing mutation invalidation refreshes
results.
