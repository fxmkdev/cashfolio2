# Testing

Scope: This document describes `apps/cashfolio-app2`. Unless noted otherwise,
paths are relative to that app directory.

## Verification Policy

When reviewing an existing PR, reuse CI results for its current revision rather
than repeating CI-covered checks locally, including inexpensive ones. Pending or
unavailable CI does not automatically trigger local replacements. Local checks
during review are reserved for concrete investigations, gaps in CI coverage, or
explicit user requests. Inspect failing CI logs and artifacts first, then run
the smallest useful local reproduction if needed.

During implementation, including fixes made during a review, run relevant
inexpensive local checks before pushing even when CI also covers them. Prefer
focused unit tests, typecheck, and lint/format checks scoped to the change where
practical. Choose checks based on the changed behavior and their actual cost;
avoid unrelated checks or repeating successful runs without new changes or a
specific reason.

Leave expensive full coverage runs, database-backed integration suites,
production builds, E2E, and full Storybook builds/tests to CI by default. Run
these locally only for a concrete investigation, a relevant gap in CI coverage,
or an explicit user request, using the smallest useful run.

Earlier green results do not validate later changes, and pending, missing,
skipped, cancelled, or inaccessible results are not passes. Report CI evidence
separately from any local execution. Commands below support both implementation
feedback and focused investigations.

See the repository's
[Verification Policy](../../../CONTRIBUTING.md#verification-policy) for
readiness requirements and exceptions for necessary setup, code generation, and
intentional coverage-baseline updates.

## Testing Pyramid

- **Unit tests (base layer)**: fast, deterministic logic tests with Vitest.
- **Integration tests (middle layer)**: multi-module server/controller behavior
  covered by Vitest suites in `src/**`.
- **E2E tests (top layer)**: user journeys and browser-level behavior with
  Playwright.
- **Storybook interaction tests**: component-level UI interaction validation via
  Storybook Vitest addon.

## Unit and Integration (Vitest)

- Framework: **Vitest** (`vitest.unit.config.ts`)
- Test files: `src/**/*.test.ts`
- Runtime: Node test environment
- Node unit discovery includes `src/**/*.test.ts`, `src/**/*.test.tsx`,
  `eslint-rules/**/*.test.ts` and `e2e/sharding/*.test.ts`. Browser-only tests
  retain their separate projects.
- Prisma client is generated before unit test runs via `pretest:unit`.
- Coverage output is published as CI artifacts, and a baseline ratchet prevents
  regressions versus the current baseline.

Commands:

```bash
pnpm --filter cashfolio-app2 prisma:generate
pnpm --filter cashfolio-app2 test:unit
pnpm --filter cashfolio-app2 test:unit:coverage
pnpm --filter cashfolio-app2 coverage:ratchet
pnpm --filter cashfolio-app2 coverage:ratchet:accept
pnpm --filter cashfolio-app2 test:unit:coverage:ratchet
```

Coverage artifacts are generated under `coverage/`:

- HTML report
- lcov report
- text summary
- JSON summary (`coverage-summary.json`)

Coverage ratchet behavior:

- Baseline is tracked in `coverage-baseline.json`.
- CI runs `test:unit:coverage:ratchet`, which fails if any of
  `statements`/`branches`/`functions`/`lines` drops below the baseline.
- When you intentionally improve coverage, update `coverage-baseline.json` in
  the same PR so future changes are measured from the improved baseline.
  Recommended workflow:

```bash
pnpm --filter cashfolio-app2 test:unit:coverage
pnpm --filter cashfolio-app2 coverage:ratchet:accept
pnpm --filter cashfolio-app2 coverage:ratchet
```

## Account book sharing

- Unit tests exercise per-book checks, verified email matching, invitation
  consumption, role-specific member responses, deletion warnings and sign-in
  return. Test a global Admin who owns one book and views another.
- Session integration tests use the pinned Logto SDK with a local identity
  provider. They retry the same link after a wrong-email rejection and verify
  that bounded expiry cleanup preserves a replacement invitation.
- The admin mutation integration suite covers the Owner constraint, concurrent
  acceptance, direct financial writes, mismatched transaction and book IDs,
  revocation and deletion races. Classification migration fixtures verify
  ownership backfill. The staging seed suite checks tester roles.
- `e2e/tests/book-sharing.spec.ts` uses separate browser contexts to share and
  revoke a book. On staging, repeat with a real sign-in and open the link under
  a different verified address first. Choose **Sign In With Another Email** and
  verify Logto prompts for authentication. Return to the same invitation and
  accept it with the invited address. Check filters, reports and transaction
  details, then revoke access and reload the shared book.

## Concurrent Mutation and Snapshot Integration Tests

Integration discovery uses the shared patterns in
`vitest.integration-suites.ts`:

| Command                       | Automatically discovered files                                            | Environment                                                          |
| ----------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `test:mutations`              | All `src/**/*.integration.ts` outside the two standalone tool directories | Disposable migrated PostgreSQL databases; mutation/snapshot settings |
| `test:staging-seed`           | `src/staging-seed/**/*.integration.ts`                                    | Staging-seed database contract and timeouts                          |
| `test:provider-usage-cleanup` | `src/provider-usage-cleanup/**/*.integration.ts`                          | Provider-cleanup database contract, standalone build, and timeouts   |

New files and nested folders are discovered without editing filename lists. The
database-free discovery guard in `src/testing/integration-discovery.test.ts`
requires every integration file to belong to exactly one suite. Keep the three
configs and CI commands separate: their prerequisites and database contracts
differ. All three disable file parallelism.

Split large suites by behavior while preserving test names, parameterized cases,
assertions, and concurrency gates. Keep fixtures beside the feature in typed
`*.test-support.ts` modules; fixture factories create mutable state per case.
Mocked harnesses register hoisted mocks before dynamically importing tested
modules and export local bindings. Each suite explicitly installs reset,
fake-timer, database setup, and cleanup hooks as appropriate. Integration
harnesses keep their disposable database safety checks and teardown.

`pnpm --filter cashfolio-app2 test:mutations` exercises public mutation handlers
against real PostgreSQL with only request authentication and Redis mocked. The
suites create and drop their own migrated disposable databases; they never
target `DATABASE_URL`. `MUTATION_TEST_ADMIN_DATABASE_URL` must point to a local
`postgres` maintenance database (default: `127.0.0.1:5433/postgres`).

Tests pause one writer after its book lock and observe the competing writer
waiting in PostgreSQL before allowing the first to commit. They cover hierarchy
cycles, sibling names, shared opening-balance account creation, cash
inheritance, archive/unarchive checks, start-date validation, and rollback. A
held-lock test keeps the holder active beyond 25 seconds, verifies the busy-book
rejection without writes, and then verifies an explicit retry after releasing
the lock. A cache-trigger deadlock test selects the public book-locking mutation
as victim and verifies a fresh transaction retries successfully without losing
the competing writer's changes. CI runs the suite in the PostgreSQL-backed
staging-seed integration job.

The same command also verifies period snapshots against real PostgreSQL. It also
pauses an account-page read after metadata loading, commits a rename and deposit
independently, and checks that rows, balances, and selector constraints all
retain the earlier snapshot while the next request sees the new state. It pauses
a read after balance loading or between pagination queries, commits an
independent deposit or settings change, and verifies that the paused dataset
retains the earlier state while the next load sees the complete committed state.
It also freezes planner statistics in its disposable database, inserts a new
three-year household fixture after analyzing existing books, and loads four
yearly snapshots concurrently under the production transaction timeout. This
guards against slow subtype-exclusion query plans before the next automatic
`ANALYZE`, alongside a concurrent account-reclassification consistency check.

`src/server/period/cache/history-cache-versions.integration.ts` checks the exact
months and years refreshed after booking edits, reassignment, date moves and
deletion. It compares both total and scoped metrics with uncached PostgreSQL
calculations using synthetic valuations and an in-memory cache. It also
exercises structural resets and the 256-boundary limit.

`e2e/tests/mutation-recovery.spec.ts` verifies rejected simple/split drafts,
archived selections, archive/delete confirmation errors, account/group edits,
and import review/inclusion preservation after a constraint refresh. The real
PostgreSQL busy-rollback scenarios live separately in
`mutation-recovery-organize.spec.ts` and `mutation-recovery-unarchive.spec.ts`
so workers can schedule each lock wait independently. `withBookLock` always
releases the book lock, including when assertions fail; production lock-wait and
retry timing remains unchanged.

## Typecheck

`pnpm --filter cashfolio-app2 typecheck` checks application code, colocated
tests and stories, E2E tests, and handwritten TypeScript tooling. The app's
`tsconfig.json` includes root-level `.ts` configuration files and TypeScript
sources under `scripts/`, `eslint-rules/`, and `.storybook/`, including
Storybook configuration, preview decorators, setup, and stubs. New files in
these locations are included automatically; add any new tooling source
directories to the typecheck as well.

## Lint

- ESLint uses a flat config in `eslint.config.js`.
- The lint gate includes TypeScript, TanStack Router, and React Hooks checks.
- React Hooks dependency and Rules of Hooks violations are configured as errors
  and fail lint.

Command:

```bash
pnpm --filter cashfolio-app2 lint
```

## E2E (Playwright)

- E2E tests use **Playwright** with **Chromium**.
- Playwright config: `playwright.config.ts`
- Tests: `e2e/tests/`
- DB/setup helpers: `e2e/support/`
- The app's `typecheck` command includes all E2E tests, helpers, global setup
  and teardown, and `playwright.config.ts`. The existing CI typecheck gate
  checks these files too.
- General Settings, report grouping/chart-type selectors, split-button actions,
  and statement-upload controls use `useHydrated` inside their lazy views to
  remain disabled in SSR until their own hydration commits. A root-level mount
  does not mean every Suspense boundary has hydrated. `hydration.spec.ts` holds
  client scripts to verify the disabled SSR controls, then releases them and
  verifies the first edit/selection/upload is retained.
- Use `uploadStatementFile` from `e2e/support/ui` for statement uploads. Unlike
  a click or fill, Playwright's `setInputFiles` does not wait for an enabled
  control. Avoid fixed sleeps or retries to compensate for lost pre-hydration
  input. Segmented-control helpers wait for the radio input to be enabled before
  clicking its label, since clicking a label does not wait for the associated
  input's enabled state. Helpers rely on locator clicks to scroll and retry
  detached elements rather than separate `scrollIntoViewIfNeeded` calls.
- `e2e/tests/period-cache-revision.spec.ts` verifies the database-owned report
  cache revision against PostgreSQL: all financial tables, settings edits,
  rollback/commit visibility, bulk statements, concurrent commits, and recovery
  from book/child deadlocks with either writer selected as the victim. Cache
  unit tests separately cover Redis failures and loads spanning a commit.

### History benchmark

The **History benchmark** workflow runs on History, valuation, cache and
benchmark changes and supports manual dispatch. Its isolated Chromium project
uses one worker, no retries, a dedicated PostgreSQL 17 database and an empty
Redis 8 instance with TimeSeries. To reproduce locally, set `DATABASE_URL` to a
disposable local database named `history_e2e` and `REDIS_URL` to a fresh local
Redis instance. Run `pnpm --filter cashfolio-app2 exec prisma migrate deploy`
and then `pnpm --filter cashfolio-app2 benchmark:history`. Discard both services
afterward. The benchmark does not flush Redis or truncate a shared test
database.

The benchmark inserts all households and runs PostgreSQL `ANALYZE` before
navigation so all repetitions use the same table sizes and up-to-date planner
statistics. The fixture includes daily cash transactions, FX, equities and
crypto. It seeds synthetic daily quotes through the full twelve calendar years,
including opening balances, without the production ten-year retention cutoff.
The E2E server blocks provider HTTP calls before dispatch. Cold means empty
History and period caches with prices available. A warm visit immediately
reloads the same view in a new document. An in-app return visits Transactions
and navigates back to History, requiring one validation and zero History
batches. A separate probe edits a balanced expense by CHF 1 while away and
checks that every published snapshot uses the new revision and the closing
balance changes by CHF 1. The timed post-edit visit must reuse all points before
yesterday's UTC month or year. Anchor the fixture span and the default chart
range to yesterday, the last closed UTC day. The newest batch recalculates just
the edited point even on the first day of a month or year. Older batches must
report only hits and zero calculation time.

An untimed check holds back the third request in both modes and verifies the
rendered chart's start and end dates against the default range. Timed visits run
without interception. Browser marks measure navigation to the first painted
chart with its default range and to the rendered full chart with navigation
available. The first published data window is measured separately, since quick
backfill can finish before the first paint. The workflow reports median times
from three fresh households per size. The `history-benchmark` JSON artifact
includes all 48 visits with route mount, first History request and response,
chart paint, completion, validation counts and per-batch server diagnostics.
Document timings start at navigation. In-app timings start just before going
back from Transactions. Timing is informational. The checks enforce bounded
publication, complete data, correct opening balances, cache reuse, invalidation
and zero provider usage.

### Query Priority

When writing Playwright tests, follow Testing Library query priority:
https://testing-library.com/docs/queries/about#priority

Use this order whenever possible:

1. `getByRole` (with accessible name)
2. `getByLabel` / `getByPlaceholder`
3. `getByText` / `getByDisplayValue`
4. `getByAltText` / `getByTitle`
5. `getByTestId` only as a last resort

Guidelines:

- Prefer queries that reflect how users find and interact with UI.
- Do not add new `data-testid` attributes by default.
- Use `data-testid` only when semantic/accessibility queries are not practical
  (for example, some AG Grid internals or repeated icon-only controls without a
  stable accessible name).
- When adding a new `data-testid`, document briefly in the test why higher
  priority queries were not sufficient.

### Auth in E2E

Playwright runs `build:e2e` (`vite build --mode e2e`) and launches
`.output-e2e`. Normal builds write `.output`. The compile-time `__E2E_BUILD__`
gate keeps synthetic identities, test-user provisioning, provider mocks, and
mock API keys in `src/e2e/` out of normal builds.

The test server explicitly sets `APP_ENVIRONMENT=e2e` and loopback `HOST`,
`NITRO_HOST`, and `BASE_URL` values. A synchronous startup guard rejects missing
test configuration and non-loopback addresses before the server listens. Allowed
hosts are `127.0.0.1`, `localhost`, and `::1`; `NITRO_HOST` takes precedence
over `HOST`. Playwright never reuses an existing server.

E2E builds always use synthetic authentication. The identity cookie selects the
test user, falling back to `E2E_AUTH_EXTERNAL_ID` and then `e2e-user`. Real
Logto authentication is exercised through normal builds.

### Valuation Provider Mocks in E2E

The E2E-only startup plugin enables MSW 3 once. Its HTTP handlers return fixed
Currencylayer, Coinlayer, and Marketstack responses without provider
credentials. The `onUnhandledFrame` hook returns a local error for unmatched
provider HTTP requests; unrelated traffic bypasses interception. Colocated
provider tests verify responses, interception, initialization, and cleanup.

### Deployment Build Smoke Test

Docker runs `test:build-boundary` immediately after the normal build. This small
test copies `.output` outside the workspace, checks bundled book-cache contracts
and exclusion of synthetic authentication/provider mocks and MSW assets, rejects
`APP_ENVIRONMENT=e2e` before listening, and verifies normal startup and public
asset serving. It needs no database or browser. For a local investigation:

```bash
pnpm --filter cashfolio-app2 build
pnpm --filter cashfolio-app2 test:build-boundary
```

Playwright runs `test:e2e-build-boundary` against its existing E2E build before
starting the test server. It checks the isolated artifact's traced interceptor
WASM, unsafe environment/host/base-URL rejection, and valid startup outside the
workspace. The full E2E suite continues to exercise valuation provider mocks.

The `Standalone authentication` CI job builds the normal artifact once and runs
both `test:build-boundary` and `test:artifact-auth` against it. The latter
requires `ARTIFACT_AUTH_DATABASE_URL` pointing to an explicitly disposable,
migrated, loopback PostgreSQL database. Its real HTTP OIDC fixture exercises
sign-in, sign-up, callback session rotation, sign-out and copied-cookie
rejection over HTTP, including redirect locations, separate secure cookies and
`no-store`. It also checks anonymous routing with an ignored synthetic identity
cookie and GET sign-out rejection. With a German browser it checks the English
default and German opt-in for Logto redirects, missing and invalid callback
sessions, and cookie cleanup. With German enabled it checks both entry points,
the saved English preference after sign-in and German again after sign-out. A
cookie-free GET checks the German document language, title and heading on the
deletion confirmation without deleting a user. No real provider credentials or
E2E runtime capabilities are used.

### Language release checks

Before enabling a language in production, run these checks on the same revision.
Record the commit, build, CI results, preview and staging links, rollback
results and any exceptions in the PR. Mark missing evidence as pending.

- Check [catalog validation](translations.md#add-a-message) in CI. Look for
  hardcoded English that extraction misses, including library controls, page
  titles and accessible names. Verify English fallback for a missing message.
- During [onboarding](../e2e/tests/onboarding-language.spec.ts), rename a
  default asset class and restore its name. Test
  [transaction entry](../e2e/tests/transaction-language.spec.ts),
  [statement import](../e2e/tests/statement-import-language.spec.ts) and
  [reporting](../e2e/tests/report-language.spec.ts). Switch languages and
  confirm that amounts, custom names and Regional Format stay unchanged. Include
  German with `en-CH` formatting.
- Check
  [invitations, deletion and the return from English Admin](../e2e/tests/customer-language.spec.ts).
  Confirm that titles and shared controls return to the customer language.
- On staging, sign in as the owner of two test books, one with a single viewer
  and one with two viewers. Select the language under review and open the
  [deletion preview](../src/routes/user/delete.tsx) at `/user/delete`. Check
  both viewer counts and the wording of each warning. Leave without submitting
  the form. For German, the
  [German Shared Books story](../src/routes/user/-delete-page-view.stories.tsx)
  also shows both counts.
- Try an expired invitation, a 404 and an unexpected route error. Compare a
  disabled bulk action's tooltip with its accessible description. Check narrow
  dialogs, grid filter instructions and keyboard navigation.
- Have a fluent speaker review the relevant glossary
  ([German](translations.md#german-glossary) or
  [Spanish](translations.md#latin-american-spanish-glossary)) and the wording in
  context. Include all 24 default asset classes, debit and credit labels,
  transactions, reports, warnings and hosted messages.
- Complete the [hosted checks](#hosted-authentication-on-staging) and rehearse
  [disabling and restoring the language](deployment.md#release-and-rollback) on
  staging. Record the saved preference, default and custom names, and sign-in
  results at each step.

### Hosted authentication on staging

Record the [Logto settings](deployment.md#hosted-authentication-language) and
results. Use a staging test inbox and a fresh browser session for each run. With
`ENABLED_UI_LANGUAGES=en,de,es` and `USE_BROWSER_LANGUAGE_ON_SIGNUP=true`,
repeat in English, German (`de-CH`) and Spanish (`es-MX`). Verify that `es-ES`
also requests Spanish with `ui_locales=es en`.

1. Open `/api/logto/sign-up`. Check the hosted language, verification prompt and
   email subject and body. Complete registration. The new user should return to
   Cashfolio in the browser language.
2. Sign out and open `/api/logto/sign-in`. Enter an incorrect password once.
   Check the error, follow the password reset flow and verify the email and
   recovery screens in the same language. Sign in with the new password.
3. Sign in as an existing user whose saved language differs from the browser.
   Hosted sign-in should follow the browser. Cashfolio should restore the saved
   language and keep Regional Format unchanged. Open **Sign-In & Security** from
   a book and from Admin using a test user with admin access. Both links should
   open Logto Account Center in the saved language. Change the language in User
   Settings and reopen the link without reloading Cashfolio. Confirm the new
   language, then sign out and check that the next hosted sign-in follows the
   browser again.
4. In a fresh session, open `/api/logto/callback` without a pending sign-in.
   Confirm the localized prompt to sign in again and restart from the app.

For the German rollback rehearsal, switch from `en,de,es` to `en,es` and
redeploy. Use a browser that prefers German then English and a user with German
saved. Check English on both sides of the sign-in redirect and in Account
Center, then restore German and confirm that the saved choice survived.

For Spanish, switch from `en,de,es` to `en,de` and redeploy. Verify English for
a saved Spanish preference, German for a browser that prefers Spanish then
German, and an unchanged saved Argentine format. Restore Spanish and check the
saved language and a shared book's default and custom names.

### Database Lifecycle

- Tests run against PostgreSQL.
- The suite runs a one-time DB reset in Playwright global setup.
- CI runs three shards with two Playwright workers per shard. Playwright keeps
  `fullyParallel=false`, so workers run spec files in parallel while tests
  within a spec file remain serial.
- Each worker gets a unique e2e auth external id through `e2e/support/fixtures`.
- Each spec file seeds an isolated account-book-scoped dataset in `beforeAll()`
  for its worker-scoped user.
- Specs that need a different authenticated user can set the e2e-only
  `cashfolio-e2e-external-id` cookie. Synthetic authentication reads this cookie
  only in an E2E build.
- Database writes require `APP_ENVIRONMENT=e2e` and an approved local/CI
  database host and database name; declaring the environment alone does not
  permit writes to an arbitrary database.
- Seeding creates:
  - a user with the worker-scoped e2e external id
  - an account book and user-account-book link
  - root account groups
  - baseline asset/expense accounts used in core transaction flows

Commands:

```bash
pnpm --filter cashfolio-app2 e2e:install
pnpm --filter cashfolio-app2 e2e
pnpm --filter cashfolio-app2 e2e:ci
```

`e2e:ci` supports:

- `E2E_WORKERS` to control Playwright worker parallelism in CI; CI defaults to
  `2` workers per shard.
- `E2E_SHARD` to run a single Playwright shard (format: `index/total`).

Default local DB URL fallback for e2e is:

`postgresql://postgres:postgres@127.0.0.1:5433/postgres?schema=public`

### Rebalancing E2E shards

For `--shard` runs, `e2e/sharding/reporter.ts` uses Playwright's `preprocess`
hook to replace the default split. Each shard starts with the same discovered
files. The reporter considers the longest files first, breaking ties by path.
For each file it estimates when each shard would finish with that file added,
assuming two workers pick up files in path order. It picks the earliest finish,
then the fewest files and lowest shard number. The estimate always models CI's
two workers so local discovery gives the same assignments. The reporter excludes
whole files assigned elsewhere without reordering tests. Keep the configured
reporters when reproducing CI locally. A CLI `--reporter` override bypasses this
hook.

`e2e/sharding/durations.json` stores median milliseconds per file. New or
renamed files get the median weight until the next refresh. Removed files cannot
run because Playwright discovers the suite independently. CI never downloads
past timings.

Refresh after major suite changes or a persistent gap in Playwright
`stats.duration` across shards. From the repository root, use the GitHub CLI to
download recent successful PR reports into a fresh directory:

```bash
timings=$(mktemp -d)
gh run list --workflow build.yml --event pull_request --status success \
  --limit 24 --json databaseId --jq '.[].databaseId' |
while read -r run; do
  gh run download "$run" --pattern 'cashfolio-app2-playwright-timings-*' \
    --dir "$timings/$run" || exit 1
  for shard in 1 2 3; do
    test -s "$timings/$run/cashfolio-app2-playwright-timings-$shard-of-3/results.json" || exit 1
  done
done && pnpm --filter cashfolio-app2 exec node e2e/sharding/refresh.ts "$timings"/*/*/results.json
```

The download loop checks for all three reports before refreshing. The script
sums first-attempt test durations within each file, including nested groups,
then takes the median across runs. Review and commit the updated JSON.

To check coverage without starting a database or browser, run these commands
from the repository root. Discovery imports the E2E fixtures, which require a
generated Prisma client and `APP_ENVIRONMENT=e2e` even in list mode.

```bash
pnpm --filter cashfolio-app2 prisma:generate
APP_ENVIRONMENT=e2e pnpm --filter cashfolio-app2 exec playwright test --list
for shard in 1 2 3; do
  APP_ENVIRONMENT=e2e pnpm --filter cashfolio-app2 exec playwright test --list --shard="$shard/3"
done
```

Each file should appear once across the three shard lists with the same tests in
the same order as the unsharded list. Compare the next PR's shard durations with
the previous runs. Worker scheduling and setup time can affect the result.

## Storybook Interaction Tests

The shared preview loader creates and loads each story's memory router before
rendering. Keep that initialization ahead of play functions; mounting an
unloaded router can leave the canvas empty when a synchronous interaction query
runs. The decorator supplies the current story through React context so the
loaded router remains stable when story args change.

The Storybook Vitest addon applies preview annotations automatically. The
browser project uses the existing TanStack stubs and loaded memory router, runs
every story in headless Playwright Chromium, and clears local/session storage
before each story. Viewport parameters preserve the 1280×900 desktop default and
390×844 mobile story. Regression assertions check viewport dimensions, initial
route state, and storage isolation between stories.

The root Vitest config lists separate unit and Storybook projects. Unit scripts
invoke the unit config directly, retaining Node execution and `coverage/` for
the unchanged ratchet. Storybook coverage writes to `coverage-storybook/`; it
must never contribute to the unit ratchet. Browser tests default to one worker
locally. The CI command sets a shared limit of two workers for Storybook and
Temporal. Unit scripts keep their own concurrency settings.

Pending-submit interactions should control when a mocked request resolves so
coverage overhead cannot end the pending state before disabled-action assertions
finish. Preserve the assertions and release the request before checking
recovery.

Run browser tests directly without starting a Storybook server:

```bash
pnpm --filter cashfolio-app2 test-storybook
pnpm --filter cashfolio-app2 test-storybook:coverage
```

For interactive debugging, optionally start Storybook in a separate terminal.
This command keeps running until you stop it:

```bash
pnpm --filter cashfolio-app2 storybook
```

## CI Quality Gates

Current CI gates for `cashfolio-app2`:

- `typecheck`
- `lint` and [translation checks](translations.md) (`i18n:check`)
- `format`
- `unit + coverage` with coverage-ratchet enforcement
- `e2e` shards (`cashfolio-app2: E2E (Shard X/Y)`)
- fixed required gate check (`cashfolio-app2: E2E Required`)
- Storybook interaction/render tests (`cashfolio-app2: Storybook Tests`)

CI stores Playwright reports, Playwright JSON timing output, and unit coverage
artifacts for troubleshooting and trend tracking.

The mutation integration suite also uses a disposable PostgreSQL database for
Admin-role and user-deletion races. It pauses one operation after acquiring the
global advisory lock, verifies that the second operation is waiting in
PostgreSQL, and checks the final active-Admin count. Logto and authentication
are stubbed; financial and user-state reads/writes use the real generated Prisma
client.

## Temporal Browser Compatibility

The root `vitest.config.ts` registers focused Chromium projects for native
Temporal and the forced polyfill in UTC, Europe/Zurich, and America/Los_Angeles.
They cover shared date/period contracts and real Mantine DateInput
display/submission round trips. An explicit project mode verifies which
implementation is selected; no global objects are patched.

After installing Playwright Chromium, run only these projects with:

```bash
pnpm --filter cashfolio-app2 exec vitest run --project 'temporal-*'
```

The Storybook Tests job builds static Storybook on PRs that run full CI,
including forks where Chromatic publishing is skipped.
[Documentation-only PRs](../../../README.md#documentation-only-pull-requests)
skip this job. The build also compiles the book cache contracts. Vitest then
runs Storybook and all six Temporal projects together with a shared Chromium
installation and failure artifacts:

```bash
pnpm --filter cashfolio-app2 exec vitest run --project storybook --project 'temporal-*' --maxWorkers=2
```

The project filters exclude the Node unit project. Browser-only
`*.browser.test.tsx` files remain excluded from Node unit tests, and unit
coverage and its baseline are unchanged. WebKit is not required; the forced
polyfill projects exercise the Safari fallback implementation in Chromium
without testing Safari-specific engine behavior.

Run affected Node date/period tests with `TZ=UTC`, `TZ=Europe/Zurich`, and
`TZ=America/Los_Angeles` when investigating timezone behavior.
