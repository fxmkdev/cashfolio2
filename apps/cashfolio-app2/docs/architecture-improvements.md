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

**High priority · Medium effort.** The editors, import review and server now
share
[booking validation helpers](../src/shared/transactions/booking-validation.ts).
The
[simple editor](../src/routes/$accountBookId/$accountId/-ledger/page-data.ts)
still allows a difference of 0.001 when deciding whether a transaction is
eligible for simple editing. For bookings in the same unit,
[import review](../src/routes/$accountBookId/$accountId/-statement-import/draft/status.ts)
and the [server](../src/server/transactions/transactions-helpers.server.ts)
compare the signed sum with zero. The
[split editor](../src/components/transaction-editor/edit-transaction-modal-validation.ts)
compares separate debit and credit totals. Both comparisons are exact, but
[moneySum](../src/shared/money.ts) can round away a small amount during addition
because it uses 40 significant digits.

**Remaining correctness work.** Sum same-unit bookings exactly before comparing
the result with zero. The balance must be independent of booking order, even
when the intermediate total needs more precision than any individual booking.

Own the pure checks in `src/shared/transactions/`. Keep checks against current
accounts and the book start date inside the locked write. Preserve mixed units
and the distinction between a security's symbol and its pricing currency.

Update the
[precision tests](../src/server/transactions/transactions-helpers-precision.server.test.ts)
that capture current rounding behavior when implementing the following target
results across all applicable paths.

| Case                                                         | Expected result                                                                                                                                            |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Same unit, amounts 0.1, 0.2 and −0.3                         | The split editor, import review and server accept the balanced transaction.                                                                                |
| Same unit, amounts 1 and −0.9999                             | Import flags the row before submission. An existing transaction opens in the split editor for explicit correction.                                         |
| Same unit, `[1e30, 1e-12, -1e30]` and `[1e30, -1e30, 1e-12]` | Each amount fits `DECIMAL(65,30)`. The split editor, import review and server must reject both orders because each leaves a balance of `1e-12`.            |
| Same symbol, different trade currencies                      | Editing only the description preserves each booking's metadata. Use the split editor if simple editing would lose it.                                      |
| Amount exceeds database precision or scale                   | Reject it before a write could round it or fail. Check the [booking column](../prisma/migrations/20250901163825_transactions/migration.sql) at its limits. |

### 2. Load the ledger from one snapshot

**High priority · Medium to large effort.** The
[ledger loader](../src/routes/$accountBookId/$accountId/-ledger/page-loader.ts)
calls up to nine server functions. Even within
[one call](../src/server/ledger.ts), the carry-forward balance and period
bookings can see different commits.

Follow the
[Accounts snapshot](../src/server/accounts/queries/page-snapshot.server.ts)
pattern. Authorize one page request and use a read-only `RepeatableRead`
transaction with one UTC cutoff. Pass its database client to the queries,
including
[recorded Gain/Loss eligibility](../src/server/accounts/gain-loss/queries.server.ts).
Close the transaction before valuation or provider calls. Preserve readers used
by other screens, including Transactions period bounds.

**Verify** by moving a booking across the period boundary during a read. The
ledger must count it exactly once, either in the carry-forward balance or in the
rows. Compare query counts, response size and load time before and after for
Owners and Viewers.

### 3. Batch statement import validation

**High priority · Medium effort.** The
[import operation](../src/server/transactions/transactions-mutation-operations.server.ts)
loads accounts and the book start date for each transaction. At the
[1,000-transaction limit](resource-limits.md), that can mean 2,000 validation
reads while holding the book lock.

After package 1, load the book and all distinct accounts once per attempt. Reuse
the account map for each transaction. Validate the whole batch before writing.
Measure write time separately before changing how inserts work.

**Verify** that one and 1,000 transactions require the same number of metadata
reads. An invalid final row must leave the entire book unchanged.

### 4. Validate read requests at runtime

**High priority · Small effort.** Apply the
[request guidelines](server/request-boundaries.md) to account navigation,
Transactions, Period overview, net worth, History and Gain/Loss reconciliation.
Parse unknown inputs with the
[shared readers](../src/server/read-input-validation.ts) and return only
declared fields. Give composite
[virtual account IDs](../src/server/period/reconciliation/period-gain-loss-reconciliation-shared.ts)
their own validation so valid links can exceed the ordinary identifier limit.

**Verify** with the
[read boundary tests](../src/server/read-input-validation.test.ts). Reject
malformed IDs before authorization or queries. Preserve defaults, ledger string
flags, stale hint fallback and virtual account links.

### 5. Keep accounting days stable across time zones

**High priority · Small effort.**
[Gain/Loss source details](../src/routes/$accountBookId/report/gains-losses/$accountId/-source-details.tsx)
format UTC bookings as local dates. Use
[DataGrid](ui/grids-and-hierarchies.md#tables) and the shared UTC formatter with
the viewer's regional format. Replace the fixed date labels in
[Ledger](../src/server/ledger-derivation.ts) and
[Transactions](../src/server/transactions-data-derivation.ts) with canonical UTC
days and format them in the grid.

**Verify** that a 1 January booking still shows 1 January in Los Angeles and
Zurich. Switch regional formats and check the date, carry-forward row and
transaction links.

### 6. Give reusable financial operations clear owners

**Medium to high priority · Large effort.**
[Account Gain/Loss](../src/server/accounts/gain-loss/range.server.ts) uses
Period internals.
[History](../src/server/period/history/period-history-scopes.server.ts) reaches
back into a Prisma module for pure group paths. Move one responsibility at a
time and update callers directly.

| Responsibility                                       | Proposed owner                   | Consumers to verify                       |
| ---------------------------------------------------- | -------------------------------- | ----------------------------------------- |
| Reference currency conversion and rate lookup keys   | Valuation                        | Ledger, Transactions, Accounts and Period |
| Holding transaction inputs and reusable calculations | Holdings                         | Account Gain/Loss and Period              |
| Book revision and cache namespace                    | Server book cache infrastructure | Returns, Gain/Loss and Period             |
| Pure group paths                                     | Shared Accounts                  | Account selectors, Ledger and History     |
| Report selection, aggregation and projections        | Period                           | Report and History                        |

**Verify** identical totals, FIFO results, missing rates and scope IDs with cold
and warm caches. Keep database revisions authoritative when Redis fails. Update
the [ownership map](architecture.md) with each move.

### 7. Share the mutation lifecycle

**Medium to high priority · Medium effort.** Start with the matching
[Accounts](../src/server/accounts/accounts-mutations.ts) and
[Transactions](../src/server/transactions/transactions-mutations.ts) handlers.
Use one server-only runner for same-origin and Owner checks, bounded conflict
retries, the book lock and optional cache cleanup after commit. Adopt it for
classification and hierarchy moves where the same rules apply.

**Verify** authorization runs once, each retry takes a fresh lock, and cleanup
runs once after a committed change. A busy book, uncertain response or failed
cleanup must never cause an automatic replay of the write. Keep the
[existing conflict policy](server/account-mutations.md#concurrent-account-book-mutations).

### 8. Return typed errors for expected failures

**Medium priority · Medium to large effort.** Replace English message matching
in the [dialog adapter](../src/components/dialogs/mutation-message.ts) one
workflow at a time. Return stable codes and safe parameters, such as the
earliest allowed booking date. Translate at display time. Coordinate editor,
import and report changes with
[multilingual UI packages 5 and 6](multilingual-ui.md).

**Verify** actual server responses in English and German. Distinguish a known
rollback from a lost response. After a confirmed save, retry only a failed
refresh. Give unknown failures a safe message.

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

**Medium priority · Small to medium effort.** Apply the
[server-only filename rule](module-boundaries.md#route-privacy-and-server-facades)
to [bulk operations](../src/server/transactions/transactions-bulk-operations.ts)
that use an injected Prisma client. Extend the TypeScript lint rules or contract
tests for direct table imports, database operations and unvalidated reads. Add
domain import checks after package 6 establishes ownership.

**Verify** each check against a failing example and a valid example. Keep RPC
facades, pure helpers and test support working under the documented rules.

### 11. Simplify the ledger controller

**Medium priority · Medium effort.** Once package 2 settles the loader contract,
separate account actions from
[ledger orchestration](../src/routes/$accountBookId/$accountId/-ledger/page-controller.ts).
Reuse the transaction workflow for mutually exclusive dialog states and give
simple edit values one type owner.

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

Start with package 1. Name the package, base revision and any parent PR in each
handoff. Record what shipped, the relevant acceptance checks, remaining gaps and
the next independent package. Follow the
[verification policy](../../../CONTRIBUTING.md#verification-policy) and report
measurements separately from estimates.
