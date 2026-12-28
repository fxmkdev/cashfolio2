# Architecture improvement plan

People should be able to trust that a transaction marked ready will balance when
saved, that a ledger reflects one committed state of the book, and that reports
show the correct accounting day. Contributors should be able to change each
financial rule in one place.

## In scope

This proposal covers the twelve recommendations from the review of
`cashfolio-app2` at `95e345eea`. Keep the
[current application layers](architecture.md), public server functions, shared
UI, Decimal and Temporal helpers, and database guarantees. Move responsibilities
in small steps as their callers change.

The review traced source and tests. Query counts below describe code paths.
Measure latency and lock duration on representative books before claiming a
performance gain.

## Proposed rollout

Numbers preserve the review's priority order. The phases group work that can
ship together. Each package can have its own PR.

| Phase                      | Work packages | Evidence to advance                                                                                              |
| -------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1. Correctness             | 1, 4, 5       | Editors and server agree, malformed reads fail early, and accounting days stay stable across time zones.         |
| 2. Database access         | 2, 3, 7       | Ledger reads stay consistent during edits. Import validation reads stay bounded. Retries preserve atomic writes. |
| 3. Domain ownership        | 6, 8, 10      | Shared financial operations have clear owners. Errors survive transport. Automated checks catch regressions.     |
| 4. Editing and maintenance | 9, 11, 12     | Stale transaction edits preserve drafts, ledger workflows still work, and the guides describe what shipped.      |

## Work packages

### 1. Share transaction rules across every editor

**Implemented.** The simple and split editors, statement importer and
transaction server functions carry amounts as plain decimal strings. Shared
[amount helpers](../src/shared/transactions/booking-amount.ts) enforce the
[booking column](../prisma/migrations/20250901163825_transactions/migration.sql)
limits and reserve enough digits to add every booking in any order.
[Unit checks](../src/shared/transactions/booking-validation.ts) still allow
mixed units. The split editor and statement review flag incomplete units and
mismatches with the selected balance account. The server checks current accounts
and the book start date again inside the locked write.

The [ledger](../src/routes/$accountBookId/$accountId/-ledger/page-data.ts) opens
the split editor for an imbalance or when rebuilding a security booking from
account defaults would change its pricing metadata. This applies to both editing
and copying. Saving a simple edit or switching to split keeps the stored pricing
currency on each unchanged account, even after account data refreshes.

See the
[precision tests](../src/server/transactions/transactions-helpers-precision.server.test.ts)
and
[request contract](server/request-boundaries.md#monetary-calculation-boundaries).
Keep these acceptance cases covered.

| Case                                                         | Expected result                                                                                                                                            |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same unit, amounts 0.1, 0.2 and −0.3                         | The split editor, import review and server accept the balanced transaction.                                                                                |
| Same unit, amounts 1 and −0.9999                             | Import flags the row before submission. An existing transaction opens in the split editor for explicit correction.                                         |
| Same unit, `[1e30, 1e-12, -1e30]` and `[1e30, -1e30, 1e-12]` | Each amount fits `DECIMAL(65,30)`. The split editor, import review and server must reject both orders because each leaves a balance of `1e-12`.            |
| Same symbol, different trade currencies                      | Editing only the description preserves each booking's metadata. Use the split editor if simple editing would lose it.                                      |
| Amount exceeds database precision or scale                   | Reject it before a write could round it or fail. Check the [booking column](../prisma/migrations/20250901163825_transactions/migration.sql) at its limits. |

### 2. Load the ledger from one snapshot

**Implemented.** The
[ledger loader](../src/routes/$accountBookId/$accountId/-ledger/page-loader.ts)
makes one authorized request. A
[read-only snapshot](../src/server/ledger/page-snapshot.server.ts) keeps account
metadata, action availability, bounds, balances, bookings and recorded Gain/Loss
eligibility together. Valuation follows commit. Transactions still uses the
standalone period bounds reader.

The [PostgreSQL test](../src/server/ledger/page-snapshot.integration.ts) commits
a move in both directions between the carry-forward and row queries. The current
load counts the booking once and retains its original eligibility. The next load
sees both updates. See [routing](routing.md#ledger-page-snapshot) for the page
contract.

Local comparison against `57f33fffc` on PostgreSQL 18.6 and Node 26.15.1. A
disposable CHF book had 40 synthetic balance accounts, two groups and 1,200
transfers, 1,000 in January and 200 in the selected February 2026 period. Both
paths returned 200 bookings and one carry-forward, with CHF 1,000 carried and
CHF 1,200 closing. After `ANALYZE`, each role had five warm-ups and 30 timed
loads.

| Role   | Path     | Calls | SQL SELECTs | JSON bytes | Load ms median / p95 | Transaction ms median / p95 |
| ------ | -------- | ----- | ----------- | ---------- | -------------------- | --------------------------- |
| Owner  | Before   | 9     | 34          | 116,839    | 14.3 / 28.4          | 4 / 7                       |
| Owner  | Snapshot | 1     | 20          | 116,966    | 14.0 / 16.4          | 12 / 14                     |
| Viewer | Before   | 9     | 34          | 116,839    | 13.1 / 19.5          | 4 / 5                       |
| Viewer | Snapshot | 1     | 20          | 116,966    | 16.2 / 36.1          | 13 / 32                     |

The in-process loader harness supplied the signed-in identity and used real
membership checks. Prisma batched some concurrent lookups. PostgreSQL logs
provided statement counts and BEGIN-to-COMMIT times. Each path also issued four
transaction control statements. Before the change, only eligibility used an
explicit transaction. The snapshot holds a connection longer. Timings include
serializing each handler result to UTF-8 JSON and exclude HTTP, wire encoding
and rendering. These measurements establish no general speedup.

### 3. Batch statement import validation

**Implemented.** The
[import operation](../src/server/transactions/transactions-mutation-operations.server.ts)
validates all transactions before the first insert. Each locked attempt loads
the book start date and distinct accounts once, then checks each transaction in
order. A
[conflict retry](../src/server/transactions/transactions-mutations-retry.test.ts)
reloads both after taking the lock again.

The
[import tests](../src/server/transactions/transactions-mutations-import.test.ts)
count two Prisma metadata calls for both one and 1,000 transactions, down from
2,000 at the [import limit](resource-limits.md). An empty batch needs none. The
[PostgreSQL test](../src/server/account-book-mutation-account-invariants.integration.ts)
checks that an invalid final row leaves transactions, bookings and the cache
revision unchanged. Insert behavior is unchanged. Measure write time separately
before changing it.

### 4. Validate read requests at runtime

**Implemented.** Account navigation, Transactions, Period overview, net worth,
History, Gain/Loss reconciliation and Flow of Funds details use the
[shared readers](../src/server/read-input-validation.ts) to validate requests
before authorization or queries. Only declared fields reach handlers. The
[report readers](../src/server/period/period-input-validation.ts) check
transfer-clearing IDs by unit component so long virtual account links still
work.

The [read boundary tests](../src/server/read-input-validation.test.ts) cover
malformed IDs, period defaults, strict Flow of Funds periods, ledger string
flags, optional hint fallback and virtual account links. See the
[request guidelines](server/request-boundaries.md#read-request-validation).

### 5. Keep accounting days stable across time zones

**Implemented.** [Ledger](../src/server/ledger-derivation.ts) and
[Transactions](../src/server/transactions-data-derivation.ts) pass UTC calendar
days (`YYYY-MM-DD`) to the [DataGrid](../src/components/grid/data-grid.tsx)
`dateString` column type.
[Gain/Loss source details](../src/components/gain-loss/recorded-gain-loss.tsx)
use the same [UTC formatter](../src/shared/date.ts) for booking timestamps. The
viewer's Regional Format controls how the day appears.

The [accounting day tests](../e2e/tests/accounting-days.spec.ts) check that 1
January stays 1 January in Los Angeles and Zurich when the viewer switches from
US to Swiss formatting. The carry-forward date stays blank and the adjustment
link opens the same transaction in the same period.

### 6. Give reusable financial operations clear owners

**Implemented.** The [ownership map](architecture.md) identifies the modules
that Report, History and account views use directly.

- [Valuation](../src/server/valuation/reference-conversion.server.ts) converts
  bookings and owns rate keys for Ledger, Transactions, Gain/Loss and Period.
  Account balances share the USD leg within a request.
- [Holdings](../src/server/holdings/transaction-inputs.server.ts) loads ordered
  transactions for the FIFO engine. [Accounts](../src/server/accounts/equity/)
  resolves equity bookings and counterparts. Both use the caller's snapshot.
- [Book cache](../src/server/book-cache/context.server.ts) owns the namespace
  and revision reads for Returns, Gain/Loss and Period. PostgreSQL remains
  authoritative if Redis cleanup fails.
- [Shared Accounts](../src/shared/accounts/group-path.ts) resolves group paths
  for selectors, Ledger and History.
- [Period](server/reporting.md) owns report selection, aggregation and the
  Report and History projections.

The [basis tests](../src/server/accounts/gain-loss/basis-cache.server.test.ts)
cover FIFO lots and missing prices. The
[History cache tests](../src/server/period/cache/period-history-metrics-cache-failures.server.test.ts)
compare exact totals and scope IDs on cold loads, warm hits and failed reads.
The
[revision tests](../src/server/period/cache/period-base-data-cache-revisions.server.test.ts)
check the next read after a Redis outage during a write.

### 7. Share the mutation lifecycle

**Implemented.** Accounts, Transactions, bulk account actions, classifications
and hierarchy moves use one
[server-only runner](../src/server/run-account-book-mutation.server.ts). It
checks same origin and Owner access once. Each attempt takes a fresh book lock
and repeats state-dependent validation in a new transaction under the
[existing conflict policy](server/account-mutations.md#concurrent-account-book-mutations).

The [runner tests](../src/server/run-account-book-mutation.server.test.ts)
simulate one rolled-back conflict followed by success and verify two locked
transactions and one cleanup after commit. No-ops skip cleanup. A busy book,
lost commit response or failed cleanup never triggers automatic replay.

### 8. Return typed errors for expected failures

**Implemented for editor dialogs, statement imports and History reports.** The
[dialog adapter](../src/components/dialogs/mutation-message.ts) renders
validated codes and parameters. Category wording uses account issue codes. The
[compatibility decoder](../src/shared/resources/legacy-mutation-error.ts)
recognizes older plain errors during rollout. Keep the existing wire codes
through rollback. Local disabled-action reasons and remaining server validator
adapters can migrate separately.

The [transport tests](../e2e/tests/expected-failures.spec.ts) inspect English
and German editor and import responses for the same date parameter and check
localized feedback.
[Import recovery tests](../src/routes/$accountBookId/$accountId/-statement-import/use-import-submission.test.ts)
distinguish rollback, lost responses and failed reads after confirmation.
History and monthly charts translate
[resource failures](../src/components/dialogs/resource-message.ts) without
showing provider text. See [save failures](translations.md#save-failures) before
adding a new code or retry action.

### 9. Protect transaction edits from stale drafts

**Medium priority · Large effort.** Start with edits to existing transactions in
the simple and split editors. Opening balances managed through account settings
keep their current behavior in this phase.

The book lock orders writes. A second tab can still
[replace bookings](../src/server/transactions/transactions-mutation-operations.server.ts)
from an old draft. Return a version when loading the transaction and send it
back on save. Compare it under the book lock before replacing any rows. The
version must reflect changes to the transaction and its bookings, including
single and bulk rebooking. Use package 8 for the conflict message.

**Verify** in two tabs. Change the amount in one, then save a description from
the other. Reject the stale save and preserve both the newer amount and the
unsaved draft. Repeat after single and bulk rebooking. Editing a different
transaction in the same book must still succeed.

### 10. Automate the most useful boundary checks

**Implemented.**
[Bulk transaction operations](../src/server/transactions/transactions-bulk-operations.server.ts)
use a server-only filename. App lint checks direct table imports, server domain
dependencies, database operations on global and injected clients, and runtime
validation for reads. See
[automated protection](module-boundaries.md#automated-protection) for the checks
and their limits.

The [import tests](../eslint-rules/module-boundaries.test.ts) and
[server tests](../eslint-rules/server-boundaries.test.ts) run passing and
failing examples through the app's ESLint configuration. The
[bulk action tests](../src/server/transactions/transactions-bulk-operations.test.ts)
exercise rebooking and deletion through their existing RPC entry points.

### 11. Simplify the ledger controller

**Medium priority · Medium effort.** Once package 2 settles the loader contract,
separate account actions from
[ledger orchestration](../src/routes/$accountBookId/$accountId/-ledger/page-controller.ts).
Reuse the transaction workflow for mutually exclusive dialog states and keep
using the [shared input types](../src/shared/transactions/transaction-input.ts).

**Verify** create, edit, copy, switch to split, rebook, delete and cancel. Check
focus, pending scroll targets, draft recovery and read-only Viewer access.

### 12. Reconcile the guides

**Low priority · Small effort.** Update guidance with each package. Reconcile
the removed `Account.assetClass` column in [Database](database.md), distinguish
rolled-back conflict retries from resubmitting a mutation in
[Resource limits](resource-limits.md), and align
[translation guidance](translations.md) with default and custom asset class
names. Check each statement against the schema, current handlers and tests
before closing the plan.

## Rollout and rollback

Keep each change independently reversible. Preserve existing callers while
migrating reads. Deploy clients that understand new error codes before removing
legacy handling. For edit versions, describe how older clients and servers will
behave during deployment and rollback before enabling enforcement.

If a comparison shows different balances, missing bookings or a change in
access, stop the rollout and restore the previous read path. For a write
failure, establish whether the operation committed before attempting recovery.
Never replay an import to diagnose an uncertain result.

## Handoff between threads

Package 2 starts the database access phase. Name the package, base revision and
any parent PR in each handoff. Record what shipped, the relevant acceptance
checks, remaining gaps and the next independent package. Follow the
[verification policy](../../../CONTRIBUTING.md#verification-policy) and report
measurements separately from estimates.
