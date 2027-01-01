# Architecture improvements

All twelve packages from the review of `cashfolio-app2` at `95e345eea` are
implemented in the repository. The record below links the code, tests and
measurements behind each change. It does not establish production deployment or
the outcome of any particular CI run. See the
[verification policy](../../../CONTRIBUTING.md#verification-policy) for the
evidence required on each revision.

The [application layers](architecture.md), public server functions, shared UI,
Decimal and Temporal helpers and database guarantees remain in place. Query
counts describe specific paths. Measure latency and lock duration on
representative books before drawing performance conclusions.

## Work packages

### 1. Share transaction rules across every editor

[#559](https://github.com/fxmkdev/cashfolio2/pull/559) and
[#566](https://github.com/fxmkdev/cashfolio2/pull/566)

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

[#582](https://github.com/fxmkdev/cashfolio2/pull/582)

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

[#581](https://github.com/fxmkdev/cashfolio2/pull/581)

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

[#576](https://github.com/fxmkdev/cashfolio2/pull/576)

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

[#575](https://github.com/fxmkdev/cashfolio2/pull/575)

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

[#585](https://github.com/fxmkdev/cashfolio2/pull/585)

**Implemented.** The [ownership map](architecture.md) identifies the modules
that Dashboard, History and account views use directly.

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
  Dashboard and History projections.

The [basis tests](../src/server/accounts/gain-loss/basis-cache.server.test.ts)
cover FIFO lots and missing prices. The
[History cache tests](../src/server/period/cache/period-history-metrics-cache-failures.server.test.ts)
compare exact totals and scope IDs on cold loads, warm hits and failed reads.
The
[revision tests](../src/server/period/cache/period-base-data-cache-revisions.server.test.ts)
check the next read after a Redis outage during a write.

### 7. Share the mutation lifecycle

[#583](https://github.com/fxmkdev/cashfolio2/pull/583)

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

[#586](https://github.com/fxmkdev/cashfolio2/pull/586)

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

[#588](https://github.com/fxmkdev/cashfolio2/pull/588)

**Implemented.** Ledger and Transactions keep the
[version](../src/server/transactions/transaction-version.server.ts) from the
original edit snapshot through simple and split edits, choice refreshes and
retries. Every locked attempt compares the persisted transaction and all
bookings before replacement. A conflict leaves the draft open. Opening balances
managed through account settings keep their existing behavior.

The [two-tab tests](../e2e/tests/stale-transaction-edits.spec.ts) cover amount
changes, single and bulk rebooking, switching to split after a conflict and
saving an unrelated transaction. The
[PostgreSQL race](../src/server/account-book-mutation-account-invariants.integration.ts)
checks a writer waiting for the book lock. Follow the
[deployment and rollback sequence](server/account-mutations.md#deployment-and-rollback)
to prevent older servers from accepting unguarded edits.

### 10. Automate the most useful boundary checks

[#587](https://github.com/fxmkdev/cashfolio2/pull/587)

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

[#590](https://github.com/fxmkdev/cashfolio2/pull/590)

**Implemented.** The
[controller](../src/routes/$accountBookId/$accountId/-ledger/page-controller.ts)
delegates account dialogs, eligibility, unarchive recovery and post-delete
navigation to
[account actions](../src/routes/$accountBookId/$accountId/-ledger/use-ledger-account-actions.ts).
One
[workflow](../src/routes/$accountBookId/$accountId/-ledger/use-transaction-workflow.ts)
manages create, copy, edit, rebook and delete. Simple and split saves keep the
[shared inputs](../src/shared/transactions/transaction-input.ts) and original
edit version. Bulk selection remains independent. The page still reads the
package 2 snapshot.

[Workflow tests](../src/routes/$accountBookId/$accountId/-ledger/use-transaction-workflow.test.ts)
cover superseded loads, cancellation, old exit callbacks, draft conversion and
version retention.
[Controller tests](../src/routes/$accountBookId/$accountId/-ledger/page-controller-dialogs.test.ts)
exercise account and bulk actions while edit or copy is still loading.
[Mutation tests](../src/routes/$accountBookId/$accountId/-ledger/page-controller.test.ts)
check period changes, scroll targets and failed rebooking. Browser coverage
includes [copy date focus and row actions](../e2e/tests/transactions.spec.ts),
[unarchive recovery](../e2e/tests/mutation-recovery-unarchive.spec.ts) and the
[Viewer story](../src/routes/$accountBookId/$accountId/-ledger/page-view-actions.stories.tsx).

### 12. Reconcile the guides

[#590](https://github.com/fxmkdev/cashfolio2/pull/590)

**Implemented.** [Database](database.md) describes assignments through
`AccountClassification`, matching the [schema](../prisma/schema.prisma) and
[migration tests](../src/server/classification-migration.integration.ts).
[Resource limits](resource-limits.md#database-retries-and-resubmission)
distinguishes a rolled-back database attempt from submitting a second request.
[Translations](translations.md#asset-class-names) covers catalog defaults,
custom translations and restore behavior. The guides link the corresponding
handlers and tests.

## Rollback and compatibility

- For differences in balances, missing bookings or changed access, stop the
  rollout and restore the previous read path. Compare the same book, period and
  role before resuming.
- For a write failure, establish whether it committed before attempting
  recovery. Never replay an import to diagnose an uncertain result. Preserve the
  error codes and legacy decoder while older clients may still be active.
- Follow the
  [edit version rollback sequence](server/account-mutations.md#deployment-and-rollback)
  before changing writers. Older servers can accept unguarded edits.
- Packages 11 and 12 share a PR. After a squash merge, revert the combined
  commit for a full rollback or restore only the affected ledger files for a
  controller regression and reconcile the guides. Keep the snapshot loader,
  version checks and import recovery from earlier packages. Neither final
  package requires a database migration.
