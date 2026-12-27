# Prisma 8 migration assessment for cashfolio-app2

**Decision accepted on December 27, 2026.** Defer the production migration. Keep
cashfolio-app2 on maintained Prisma 7.x releases and reassess Prisma 8 in
Q2 2027.

**Proposed target.** If the review supports migration, aim to complete a tested
transition by Q1 2028, leaving a buffer before
[Prisma 7 ORM and CLI fixes end on June 22, 2028](https://www.prisma.io/docs/versioning-and-support).

**Scope.** This assessment compares the [7.10.1 installation](../package.json)
at revision `ca453b267` with Prisma 8.0.1 as of December 27, 2026. This source
review did not run Prisma 8 against the app or its databases. The effort
estimate and migration phases below are proposals.

## Why defer

[Prisma’s release notes](https://github.com/prisma/orm/releases/tag/v8.0.1)
identify 8.0.1 as the first stable release on December 22, 2026. The
[December 25 changelog](https://www.prisma.io/changelog/2026-12-25) confirms
PostgreSQL general availability and CLI 8.0.1. The steps for people upgrading
release candidates do not apply here.

[The support policy](https://www.prisma.io/docs/versioning-and-support) covers
bugs and security issues in Prisma ORM 7 and its CLI through June 22, 2028.
Fixes ship in newer 7.x releases. Keep the app, lockfile and migration image
current. The policy gives GA interfaces compatibility guarantees within v8, with
exceptions including security fixes. It promises 12 months of critical bug and
security fixes for v8 after v9 ships.

| Choice                | Benefit                                                                                                                        | Cost and risk                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Maintain 7.x now      | Keeps the current release and recovery process. Bug and security fixes remain available.                                       | Apply new 7.x releases as fixes ship. Delaying past the proposed review reduces time for testing.                             |
| Adopt 8 in phases     | Rejects undefined filters, requires explicit full-table writes, adds typed SQL and row locks, and lets CI verify schema drift. | Two clients and connection pools coexist temporarily. Queries, error handling and migration tools need separate verification. |
| Switch in one release | Avoids maintaining two clients.                                                                                                | A query regression and a broken database bootstrap could ship together. Recovery is harder to isolate.                        |

**Revisit sooner** if a needed fix is unavailable on 7.x, the support policy
changes or a measured bottleneck benefits from v8. Check newer releases for role
filters and pool wait controls. No Cashfolio performance gain has been measured.
If the pilot cannot show parity, keep patching 7.x and review unresolved gaps
quarterly.

## What blocks production

- **Accounting correctness.** The
  [schema bridge](https://www.prisma.io/docs/cli/configuration#use-a-prisma-orm-7-schema)
  preserves the old schema syntax but replaces `Prisma.Decimal` with BigNumber.
  Preserve NUMERIC(65,30), exact SQL sums and decimal.js rounding. A booking
  edit must commit all legs together or restore every original leg and cache
  revision.
- **Access and concurrency.**
  [V8 removes list filters, maxWait and Prisma error codes](https://www.prisma.io/docs/orm/coming-from-prisma-orm-7#not-available-yet).
  Prove the last-admin guard, tenant isolation, lock handling, retries and
  provider deadlines with real PostgreSQL connections.
- **Database reconstruction.** A baseline inferred from models cannot recreate
  the functions and triggers in the 70 SQL migrations. An empty database must
  enforce the same ownership, protected accounts, classifications and cache
  behavior as an upgraded one.
- **Release tooling.** The v8 CLI rejects the current generate and migrate
  deploy commands. Docker installs a second CLI outside the workspace lock.
  Check both graphs, the deployed PostgreSQL versions and privileges, and the
  final Fly image before switching commands.

## Proposed phases and effort

The
[one-pass guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql)
moves migration ownership and the entire client together. The
[incremental guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql-incremental)
starts at our exact version. It allows both clients to use the same tables.
Budget for two pools and two toolchains while migrating. Keep each database
transaction on one client.

**Allow 26–45 engineer-days** for one engineer familiar with the app, excluding
rollout observation time. The estimate reflects the
[query inventory](#3-queries-and-authorization), separate runtime and migration
packaging, and the need to test two database histories. It assumes the existing
database can stay in place, no business data conversion and no upstream fixes.
Re-estimate after the first pilot. Budget separately for a server upgrade or a
contract mismatch that requires schema changes.

1. **Check feasibility (2–4 days).** Use disposable PostgreSQL 17 and a
   sanitized populated clone. Check PostgreSQL versions, permissions and SQL
   objects. Capture v7 results and performance as a baseline.
2. **Run both clients (3–5 days).** Follow the
   [incremental guide](https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql-incremental).
   Move v7 to `@prisma/prisma7` and `prisma7.config.ts`. Keep v7 as sole
   migration owner. Run `prisma7 generate` and `prisma7 migrate deploy` through
   the versioned CLI. Emit v8 contract files with `prisma contract emit`. Run
   `prisma db verify --schema-only` on the clone and resolve any drift before
   piloting the authorized
   [getTransaction read](../src/server/transactions/transactions-queries.ts). On
   fixed data, compare the transaction, ordered booking legs and exact values
   from both clients before numeric API conversion. Include a denied read for a
   second book.
3. **Convert reads (7–12 days).** Establish browser-safe enums and types. Port
   book-scoped reads, reports, aggregates and raw History queries. Match
   ordering, dates, authorization, exact balances and cache payloads.
   Investigate query count increases, especially where v7 batched lookups.
4. **Convert writes (6–10 days).** Port complete transactions, then admin, auth,
   seed and cleanup paths. Use one client per transaction. Prove failure
   recovery, concurrency and money round trips in both directions.
5. **Transfer migrations (5–9 days).** Freeze schema changes. Rehearse signing,
   baselining, custom SQL and verification on a clone and a new database.
   Package and test the real Docker release command. Sign existing targets only
   after rehearsal.
6. **Release and retire v7 (3–5 days).** Run final CI, preview and staging, then
   promote the app alone. Observe a full reporting and scheduled cleanup cycle.
   Retire v7 runtime dependencies only after rollback rehearsal and acceptance.

## Tests and rollback

**Require before promotion.** Run the
[CI and database checks](#8-ci-and-release-evidence) on the release revision.
Require exact financial parity, including the 10⁻³⁰ cancellation test. Block on
cross-book access, duplicate effects, lost updates, unexpected DDL, or
repeatable latency or pool regressions.

**While v7 owns migrations.** Before rollout, record the last known good image
digest and confirm that the image and a restorable database backup are
available. Route the entire affected operation back to v7 or redeploy that image
against the unchanged schema. Confirm sign-in, a book-scoped read, a balanced
edit, period totals and cache refresh. Never replay a write with unknown commit
status.

**After ownership changes.** Keep the v8 release command in a tested fallback
image with compatible application code. Do not let an old Fly hook restart v7
migrations. On a failed release, stop promotion and inspect migration status,
signatures, schema and affected rows before retrying.

**If data or schema is incompatible.** Stop writers, including jobs. Prefer a
reviewed forward repair. If recovery requires a restore, use a rehearsed backup
or point-in-time copy, reconcile later writes, invalidate affected caches and
verify balances, owner constraints and triggers before reopening. An image
rollback cannot reverse database changes.

## Compatibility findings

### 1. Schema and packages

**The stack fits on paper.**
[Supported versions](https://www.prisma.io/docs/orm/supported-versions) require
PostgreSQL 15+, Node 26 or another supported line, and TypeScript 5.9+ when
used. CI and Compose run PostgreSQL 17. The app uses Node 26 and
[strict mode with ESNext, Bundler and JSON imports](../tsconfig.json).
[Typechecking uses native TypeScript 7](../../../CONTRIBUTING.md#compiler-tooling).
Tools that consume the compiler API use TypeScript 6. Check the emitted types
with both toolchains. Confirm the actual server versions, connection limits and
privileges in preview, staging and production before any pilot.

[The lockfile](../../../pnpm-lock.yaml) resolves the CLI, client and PostgreSQL
adapter to 7.10.1. It already contains pg and its typings at 8.23.1
transitively. Declare pg ≥8.22, @types/pg ≥8.20, temporal-polyfill, the
PostgreSQL runtime and its platform peers directly per the guide. Check for a
single compatible set of framework, SQL family, Postgres target and toolchain
packages. Match the CLI to the toolchain it ships. Patch numbers can differ.

**Start with the [existing schema](../prisma/schema.prisma).** Its 16 models and
10 enums use explicit joins, native PostgreSQL enums and composite keys. Use
`prisma7Schema()` in the new v8 config. Preserve
[the current config's](../prisma.config.ts) dotenv loading and strict URL checks
for database commands. Inspect the emitted contract for overlapping book keys,
self-relations, cascade/restrict rules, ID defaults, `@updatedAt`, UUID and JSON
database defaults and the roles array. Test new IDs without rewriting stored
ones.

**Admin read pilot.** The
[roles migration](../prisma/migrations/20251016193737_add_user_roles/migration.sql)
allows null array elements, and the
[v7 schema bridge](https://www.prisma.io/docs/cli/configuration#use-a-prisma-orm-7-schema)
can return them. Seed `[ADMIN, NULL]` and `[NULL]` through SQL. On the server,
drop null elements and validate the remaining values against `UserRole` before
passing them to [`toAdminUserListItem`](../src/server/admin-users.ts). Assert
that the UI receives `[ADMIN]` and `[]` respectively and that a null element
alone never grants admin access.

The
[bridge mappings](https://www.prisma.io/docs/cli/configuration#use-a-prisma-orm-7-schema)
retain UTC JavaScript Dates for plain DateTime. No field uses @db.Date. Keep
timestamp(3) and test UTC month boundaries. If adopting native v8 syntax later,
explicitly preserve timestamp storage, numeric precision, PostgreSQL enum types,
CUID behavior and SQL defaults. Translate `dbgenerated()` to the native SQL
default syntax and check CUID version compatibility. A bare native DateTime or
Decimal can change storage.

### 2. Client, types and browser code

[Prisma’s API comparison](https://www.prisma.io/docs/orm/coming-from-prisma-orm-7)
replaces generated PrismaClient and PrismaPg construction with the PostgreSQL
runtime loaded from contract.json and contract.d.ts. Replace generated payload
and input types with contract models, projections and inferred results. Keep
[the server singleton](../src/prisma.server.ts), development reuse, explicit
connection deadlines, startup failure on an unavailable DB and clean shutdown.
Test a real query. Current casts can hide incompatible types. Move History’s
`$extends` timing to middleware and check that transaction queries still appear
once.

**385 TypeScript files** under src and e2e reference generated paths, including
tests and stories. Of those, 337 reference enums and 69 reference the client,
with overlap. Most enum changes can be mechanical. Introduce a pure shared
export for string values and types, checked against `db.nativeEnums.public` in a
server test. Keep database code and the contract out of browser bundles. Update
[the import rule](../eslint-rules/no-ui-dependencies.ts), generated-file
exclusions, [AGENTS.md](../../../AGENTS.md) and app docs together before
retiring the old enum path.

### 3. Queries and authorization

A text scan found **251 direct model method matches** in src .ts files outside
test, integration and story suffixes. These include 70 findMany, 38
findUniqueOrThrow and 18 groupBy calls. The scan counted calls such as
`.booking.findMany(` with a schema model name followed by a CRUD or aggregate
method. It misses multiline chains and may include unrelated matches.

- Rewrite options objects as chained queries under `db.orm.public`. Keep all
  columns of each compound key. Check ordering, nulls, includes, pagination, row
  counts and empty results.
  [Bridged unique indexes](https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql#52-rewrite-each-query)
  need an explicit filter and first/firstOrThrow for keys such as externalId and
  tokenHash. Check RUNTIME.NO_ROWS. Automatic findUnique batching goes away.
- Reject a missing required book ID before the query. Build optional conditions
  explicitly.
  [Undefined filters now fail](https://www.prisma.io/docs/orm/fundamentals/optional-filters),
  and unfiltered bulk writes require explicit intent. Test that identical IDs in
  different books never cross the book boundary.
- [List filters are unavailable](https://www.prisma.io/docs/orm/coming-from-prisma-orm-7#not-available-yet).
  Both [last-admin protection](../src/server/admin-mutation.server.ts) and
  [staging seed](../src/staging-seed/writer.ts) use roles.has. Use a
  parameterized PostgreSQL array membership check in the existing transaction.
  Preserve the target exclusion and deletionPending condition in the guard. Race
  two demotions and prove an active admin survives.
- Rework
  [invitation upserts and duplicate handling](../src/server/book-sharing.server.ts)
  with explicit conflict keys and onConflict where appropriate. Test concurrent
  acceptance, duplicate revocations, nested writes and database NULL versus JSON
  null in
  [CSV settings](../src/server/accounts/mutations/account-edit.server.ts).
  Nested upsert and relation set have no direct equivalent. Inspect each use
  before choosing separate statements.
- Replace `$queryRaw`, `$executeRaw` and `Prisma.join` with parameterized raw
  queries or the typed SQL builder. Declare result columns and test decoding of
  numeric text, timestamps, booleans and bigint. Keep SQL window aggregates and
  transaction-local settings intact.

### 4. Transactions and retries

The source contains 15 direct `.$transaction(` calls in non-test TypeScript.
[V8 transactions](https://www.prisma.io/docs/orm/fundamentals/transactions)
support isolation and timeout through a callback. Query only through its
transaction handle. Without a configured timeout the callback has no default
time limit. Preserve read-only Repeatable Read snapshots for reporting, Read
Committed for serialized book edits, and advisory locks for auth and admin
operations.

**Walkthrough of a failed edit.**
[The handler](../src/server/transactions/transactions-mutations.ts) checks
access before retrying.
[The transaction](../src/server/account-book-mutation.server.ts) locks the book
with FOR UPDATE, a 25-second lock timeout and a 30-second transaction limit.
[The edit](../src/server/transactions/transactions-mutation-operations.server.ts)
validates accounts, deletes old bookings and creates replacements with the same
book key. Fail after deletion. Both old legs and the cache revisions must
survive unchanged. Retry only after rollback. On success, invalidate Redis once
after commit.

[The retry helper](../src/server/database-conflict-retry.server.ts) uses Prisma
error classes, P2034 and P2010 metadata. V8 exposes SQLSTATE on the error or its
cause at commit. Exercise 40P01 and 40001 with real competing connections,
retaining three attempts and 100/200 ms delays. Keep 55P03 as book busy and
23505 as a unique conflict only in the intended operation. Test timeouts,
missing rows, staging retries and cleanup classifications. Never retry an
ambiguous commit as a confirmed rollback.

**The `maxWait` option is absent.**
[Provider usage](../src/server/valuation/provider-usage-db.server.ts) limits the
pool to one, waits 250 ms, allows a 750 ms transaction and sets local statement
and lock deadlines. [Cleanup](../src/provider-usage-cleanup/store.ts) splits an
overall budget and staging seed allows a 20-second wait. Bound pool acquisition
separately and test exhaustion, slow connection setup and cancellation. Verify
work cannot write after its deadline or stall a user request.

### 5. Financial values

[Booking.value](../prisma/migrations/20250901163825_transactions/migration.sql)
is the sole Decimal column, stored as NUMERIC(65,30).
[The bridge](https://www.prisma.io/docs/cli/configuration#use-a-prisma-orm-7-schema)
reads and writes BigNumber from @prisma/orm-postgres/runtime. Keep
[MoneyDecimal](../src/shared/money.ts) for arithmetic at 40 significant digits
with half-even rounding. Convert BigNumber through exact decimal text on read
and construct BigNumber from exact decimal text for writes. Never pass through a
JS number in storage or aggregation.

Compare raw SQL numeric text, ORM grouped sums, FIFO and gain/loss results,
[cache encoding](../src/server/money-cache-codec.ts) and the existing numeric
API boundary separately. Preserve
[History’s PostgreSQL sums](../src/server/period/base-data/history-balances.server.ts)
before rounding. Reuse
[the cancellation fixture](../src/server/period/base-data/period-base-data-snapshot.integration.ts)
where the result is exactly 10⁻³⁰. Require exact parity for zero, negative
values, ties, large magnitudes, split dates and empty months. Exercise v7 write
→ v8 read and edit → v7 read, and the reverse.

### 6. Migrations and database ownership

**A fresh database is the hardest release gate.** There are 70 SQL migrations.
[Database behavior](database.md) extends beyond the schema.
[Prisma 8 contracts](https://www.prisma.io/docs/orm/contract-authoring/advanced-postgresql#limitations)
can describe checks and partial indexes, but omit functions, triggers, roles and
grants. Signing an existing database cannot prove a new one works.

1. Keep v7 as sole migration owner until the v8 client passes. Check the emitted
   contract against a disposable, populated copy with `db verify --schema-only`.
   Investigate every finding, especially enum arrays, UUID/JSON defaults,
   numeric precision, foreign keys, expression indexes and checks. Never remove
   an accounting constraint to make verification pass.
2. Freeze schema changes for handoff. Finish pending v7 migrations and archive
   the SQL, checksums, configuration and recovery image.
   [Sign a matching populated clone](https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql-incremental#41-sign-the-existing-database)
   with `db sign`. This writes metadata in prisma.signatures plus a snapshot and
   db ref. If a v7 migration intervenes, emit, verify and sign again.
3. Use
   [migration plan](https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql#31-plan-the-baseline-migration)
   to produce a baseline and zero application changes. Review and commit the
   entire migration graph, refs and emitted contract. The v8 CLI does not replay
   `prisma/migrations`. Supply missing objects with reviewed rawSql operations
   and recompile, or a separately versioned bootstrap for new databases. Keep
   historical transformations out of a fresh install. Block handoff if either
   path diverges.
4. Compare three PostgreSQL 17 databases. Replay v7 from empty as the reference.
   Build another from empty with v8. On the populated signed clone, v8 must skip
   baseline creation and preserve all rows. Run `prisma db migrate` twice and
   [db verify](https://www.prisma.io/docs/cli/db-verify) separately. Compare
   normalized catalog definitions, permissions and data. Account for tooling
   metadata explicitly.

   For `AccountBookInvitation`, the
   [sharing migration](../prisma/migrations/20261227150000_account_book_sharing/migration.sql)
   creates `UNIQUE` constraints on `tokenHash` and `(accountBookId, email)`. The
   [bridge maps uniqueness annotations to indexes](https://www.prisma.io/docs/guides/upgrade-prisma-orm/postgresql#52-rewrite-each-query).
   In each database, match both
   [`pg_constraint`](https://www.postgresql.org/docs/17/catalog-pg-constraint.html)
   rows to their backing indexes via `conindid = pg_index.indexrelid`. Compare
   the constraint and index definitions, including key order. Block handoff if a
   constraint is missing, even when a standalone index rejects duplicates.

5. Test
   [one owner per book and deferred checks](../prisma/migrations/20261227150000_account_book_sharing/migration.sql),
   protected accounts, tracking checks, default classifications, rename
   compatibility, cache revision and History triggers on insert, update, cascade
   and rollback. Compare actual behavior as well as DDL. Verify the release role
   can sign and migrate and the verification role can read prisma.signatures.
6. Only after rehearsal, sign each existing target once at the same schema
   revision. Do not sign empty databases. Use one serialized v8 migration job
   per target, check the expected ref and require full verification before
   serving. Never run two migration owners. Preserve `_prisma_migrations` and
   old SQL for forensics and recovery. Retire active v7 tooling after the
   rollback window.

### 7. Docker and Fly

[The Dockerfile](../Dockerfile) builds with Node 26.15.1 slim and a frozen pnpm
install. A separate migration-tools stage installs Prisma 7.10.1 and dotenv
independently. During coexistence use the versioned v7 CLI and matching config
for releases. At handoff, package the compatible v8 CLI, runtime peers, config,
schema, emitted files, compiled migrations and refs at the paths the final image
uses.

Keep offline generation and emission possible without DATABASE_URL. Require the
URL for database operations. Recheck
[the workspace policy](../../../pnpm-workspace.yaml), including the 24-hour age
rule, build approvals, OpenSSL needs and
[the scoped Effect override](../../../docs/dependency-maintenance.md#security-overrides-and-verification)
in both dependency graphs before removing anything. Test the shipped Nitro
server, staging seed and provider cleanup bundles independently.

[Fly’s release command](../../../.github/actions/deploy-cashfolio-app2/action.yml)
calls [a wrapper](../scripts/prisma-migrate-deploy-with-retry.sh) with a fixed
binary path and six attempts for P1001 or reachability text. Change binary,
command and config together. Test actual CLI exit codes and structured errors.
Retry only known transient connectivity failures before execution. Stop on
drift, permissions, bad hostnames or an uncertain migration outcome. A no-op
migrate and a successful first query can both miss drift.

### 8. CI and release evidence

[App scripts](../package.json),
[build.yml](../../../.github/workflows/build.yml),
[history-benchmark.yml](../../../.github/workflows/history-benchmark.yml) and
migration fixtures invoke v7 commands directly or indirectly. Keep historical
tests like
[partial migration replay and recovery](../src/server/balance-account-migration.integration.ts)
and
[classification migration](../src/server/classification-migration.integration.ts)
on an isolated v7 harness until replaced by equivalent evidence.

- **Build.** Require clean installation, generation without secrets, no contract
  diff after emission, compatible peers, strict typecheck, lint, format,
  workflow checks, coverage ratchet, Storybook and production bundle boundary
  checks. Run the actual container release path against both database shapes.
- **Behavior.** Keep artifact auth, database-backed mutation and locking tests,
  staging seed, provider cleanup and sharded Playwright. Extend the
  [book lock](../src/server/account-book-mutation-locking.integration.ts),
  [admin](../src/server/admin-mutation.integration.ts),
  [retry](../src/server/transactions/transactions-mutations-retry.test.ts) and
  [precision](../src/server/transactions/transactions-helpers-precision.server.test.ts)
  suites. Add v7/v8 comparisons against the same deterministic fixtures. Require
  zero unexplained row, API, cache, precision, access or rollback differences.
- **Operations.** Preview uses a separate Neon branch. Require all applicable
  jobs before promotion. Make provider cleanup a required gate because
  [the staging job](../../../.github/workflows/build.yml) currently omits it.
  Compare History benchmark output, query counts, startup time, pool use and p95
  latency on matched datasets. Investigate any repeatable regression before
  promotion.
- **Recovery.** Rehearse restoring the retained image with real release hooks.
  The [manual deployment workflow](../../../.github/workflows/deploy.yml)
  defaults to deploying Redis too. Select only the app for this change. After
  database ownership changes, use a tested rollback image or release override
  that keeps the correct migration owner. Follow the
  [existing recovery guidance](deployment.md#balance-account-type-cutover) for
  write isolation and data reconciliation.
