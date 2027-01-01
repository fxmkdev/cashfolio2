# Deployment

## Display language

Set these GitHub environment variables independently in `preview-cashfolio-app`,
`staging-cashfolio-app` and `prod-cashfolio-app`. The shared deploy action puts
them in the Fly runtime configuration. Redeploy and reload the page after a
change. For local development, set them before starting the server.

| Variable                         | Default | Behavior                                                                                    |
| -------------------------------- | ------- | ------------------------------------------------------------------------------------------- |
| `ENABLED_UI_LANGUAGES`           | `en`    | Use `en,de,es` for English, German and Latin American Spanish. English is always available. |
| `USE_BROWSER_LANGUAGE_ON_SIGNUP` | `false` | Only `true` starts new users in browser mode. Existing users keep their preference.         |

### Release and rollback

Enable one language at a time in preview and staging. Complete the
[language release checks](testing.md#language-release-checks) before enabling it
in production. For example, add `es` to `en,de` and redeploy. Leave the signup
policy unchanged. Check that existing users can opt in and that automatic
selection follows the browser. Monitor errors and user feedback.

If a translation makes a financial action unclear, saves fail or pages render
inconsistently, remove only the affected language and redeploy. Restore the
previous Logto settings if needed. Keep saved preferences, book data and the
database schema intact. An explicit choice of a disabled language falls back to
English. Automatic selection follows the next supported browser preference.
[Regional formats](translations.md#spanish-regional-formats) remain available
regardless of the enabled languages.

Verify the fallback on a fresh request, after reload and through hosted sign-in.
Check that default asset class names follow the fallback language and custom
names stay unchanged. After the fix, re-enable the language on staging and
verify that saved choices and translated defaults return without editing any
books. Then restore production access.

### Hosted authentication language

[Sign-in and sign-up](../src/auth/logto.server.ts) match the browser against
`ENABLED_UI_LANGUAGES` before the user is known. Both send Logto an explicit
[`ui_locales`](https://docs.logto.io/end-user-flows/authentication-parameters/ui-locales)
of `es en` for Spanish, `de en` for German, or `en` for English. Cashfolio uses
the same browser matching for callback errors. After sign-in the saved
preference takes precedence. Account Center links use that resolved customer
language, even from Admin. Signing out returns to browser matching.

These settings were visible through the deployment environments'
`LOGTO_ENDPOINT` and Logto's public `GET /api/.well-known/experience` on
2026-12-27.

| Environment | Logto mode               | Auto-detect | Fallback |
| ----------- | ------------------------ | ----------- | -------- |
| Preview     | Sign-in and registration | On          | English  |
| Staging     | Sign-in and registration | On          | English  |
| Production  | Sign-in only             | Off         | English  |

Preview and staging share one endpoint. Coordinate any hosted changes across
both. All three use email and password with email recovery. Registration
requires email verification where enabled. The public settings showed empty
`customContent` in each environment.

Before enabling a language, check each tenant's
[language settings](https://docs.logto.io/customization/localized-languages) for
support for that language, custom phrase overrides and the subject and body of
verification and password reset emails. These details are unverified in the
public settings. Record the results alongside the
[hosted staging checks](testing.md#hosted-authentication-on-staging).

## Return feature toggles

Return is controlled independently for the Accounts list and Account detail page
using server runtime environment variables. Both default to disabled; only the
exact value `true` enables a feature.

| Variable                        | Enabled behavior                                                                      | Default |
| ------------------------------- | ------------------------------------------------------------------------------------- | ------- |
| `ACCOUNTS_LIST_RETURN_ENABLED`  | Show the Accounts-list Return column, Return Basis selector, and calculation drawer   | `false` |
| `ACCOUNT_DETAIL_RETURN_ENABLED` | Show the Account detail Return section, Return Basis selector, and calculation drawer | `false` |

Set these variables in the app's GitHub deployment environment. The deployment
workflow passes them through the shared deploy action into Fly runtime
configuration, so the same container image supports all combinations. For
example, set `ACCOUNT_DETAIL_RETURN_ENABLED=true` and leave
`ACCOUNTS_LIST_RETURN_ENABLED=false` to enable only detail-page Return. For
local development, set the same variables in the server environment before
starting the dev server.

Deploy after changing GitHub variables, then reload browser tabs. Direct runtime
configuration changes require replacing/restarting the app Machines and a
browser reload. Disabled features hide their UI and make no new Return requests
from newly loaded pages. Return RPCs remain available, so already-open tabs may
continue calculations until reloaded. Gain/Loss remains available independently.
No database migration or Return cache invalidation is required.

## Session security cutover

The `20261027120000_add_auth_sessions` migration adds server-side authentication
storage without changing existing financial data. Apply it before replacing app
Machines. New code ignores legacy encrypted `logtoCookies`; everyone must sign
in again once after this deployment. No cookie/session migration is supported.

Finish replacing **all** old Machines before considering the cutover complete:
old code can still accept legacy cookies during a rolling deployment. Do not
roll back to a version that accepts legacy cookies. `SESSION_SECRET` must remain
configured and is used to encrypt database-held provider credentials. Rotating
it makes existing session payloads unreadable and requires another sign-in.

Verify sign-in, callback token rotation, copied-cookie rejection after logout,
and deletion retries in preview. Normal sessions have a fourteen-day absolute
lifetime and twenty-four-hour idle timeout; pending sign-ins expire after ten
minutes. PostgreSQL availability is required for authenticated access. Redis
remains optional for valuation caching and is not an authentication dependency.

The follow-up `20261028193000_add_auth_subject_revocations` migration backfills
permanent hashed markers for existing pending deletions. Callback provisioning
and deletion reservation must both run the new subject guard on every Machine;
older instances do not write markers. Drain authentication/deletion requests
during this cutover, replace all old instances, then discard outstanding
anonymous sign-ins before resuming traffic:

```sql
DELETE FROM "AuthSession" WHERE "userId" IS NULL;
```

This prevents pending callbacks from spanning a deletion performed by old code.
Users with an interrupted sign-in can restart it; active authenticated sessions
keep their existing deadlines. Do not remove the revocation markers when
cleaning up expired sessions or deleting users.

`cashfolio-app2` builds a TanStack Start production runtime with Nitro and runs
the generated Node server from `.output/server/index.mjs`.

## Application version

CI passes the generated `version`, including any prerelease suffix, to Fly as
the `APP_VERSION` Docker build argument. The final stage sets
`npm_package_version` after copying the runtime files. This keeps the generated
version out of the dependency install and application build layers. Changes to
the copied package manifests, lockfile or workspace policy still invalidate the
frozen install.

The server reads `npm_package_version` first. If it is empty or unset, as in a
standalone build without a version argument, the server checks package metadata
and falls back to `unknown`. The image tag and OCI version label use `v`
followed by `version_with_sha`.

## E2E build isolation

Deployment images always run the ordinary `pnpm build` artifact in `.output`.
The separate `build:e2e` command writes `.output-e2e`, which is excluded from
Git and Docker contexts. Do not deploy or copy E2E artifacts to Fly.

Normal servers refuse startup when `APP_ENVIRONMENT=e2e`. E2E builds require
that environment and explicit loopback listening and base URLs; synthetic
authentication and provider mocks are always enabled in those builds. Runtime
configuration cannot activate these capabilities in a normal build. The startup
guard runs synchronously before the Node listener. No database migration or
change to the normal start command is required.

Docker runs `test:build-boundary` after building the normal artifact. It copies
`.output` outside the workspace and verifies that setting `APP_ENVIRONMENT=e2e`
causes the standalone server to reject startup. It also checks lazy server
chunks for unresolved book-cache package imports, excludes E2E capabilities and
MSW assets, and verifies normal startup and public asset serving. The existing
image-build dependency gates preview and staging deployments. Unit tests cover
configuration cases; the E2E suite covers test-build behavior. See
[Testing](testing.md#deployment-build-smoke-test).

## Shared book-cache contracts

The Docker build copies the `@cashfolio/book-cache-contracts` manifest before
the frozen dependency installation and its source before building the app. The
app's build commands compile the package to ESM JavaScript and declarations, and
Vite bundles it into the server artifact. The final image continues to copy
`.output` without workspace sources or a workspace dependency installation.
Package checks run separately in CI and gate staging deployment. See the
[package documentation](../../../libs/book-cache-contracts/README.md) for the
shared contract boundary and local checks.

## Nitro version pin

The app pins stable
[Nitro 3.0.26122300](https://github.com/nitrojs/nitro/releases/tag/v3.0.26122300)
with [Vite 8.4.6](https://github.com/vitejs/vite/releases/tag/v8.4.6). The
`nitro/vite` plugin resolves the installed builder. Node 26 meets Nitro's
minimum of 22.22.0. Nitro resolves H3 2.1.2 and ocache 0.3.3 without an
override. The current TanStack Start graph no longer includes `h3-v2`.

This release changes the static asset manifest and Vite WASM handling. Keep the
default Node FastResponse, explicit runtime plugins, separate normal and E2E
outputs and standalone Node command. Verify public assets and
[MSW runtime assets](#msw-runtime-assets) in the isolated outputs, plus
authentication, Docker and preview checks on the final revision. Check published
requirements when changing the pin.

```bash
pnpm view nitro version dist-tags engines dependencies peerDependencies --json
```

The `Standalone authentication` CI job checks the normal artifact outside the
workspace against disposable PostgreSQL and a local HTTP OIDC fixture. It
exercises anonymous, sign-in/sign-up, callback, and POST sign-out redirects,
separate secure cookie headers, session rotation/revocation, invalid callbacks,
and `no-store` headers. Its database is explicit and loopback-only; it never
uses the E2E authentication bypass. This check gates staging deployment.

## MSW runtime assets

For E2E builds only, Nitro traces the full `@mswjs/interceptors` package through
`traceDeps: ["@mswjs/interceptors*"]` in `vite.config.ts`. MSW 3's Node
interceptors load `llhttp/llhttp.wasm` relative to their module at runtime;
bundling the JavaScript alone relocates that lookup and omits the binary.
Tracing preserves the package layout and includes its WASM asset in
`.output-e2e`, so the built E2E server can initialize provider mocks without the
workspace installation. Keep this rule when updating MSW or Nitro, and verify
built-server E2E startup before removing it. Playwright runs
`test:e2e-build-boundary` after its build: the check copies `.output-e2e`
outside the workspace, validates the traced WASM binary, checks rejected unsafe
configurations, and starts the valid isolated artifact to serve a public asset.
Normal-artifact checks reject bundled synthetic authentication/provider mocks
and MSW assets.

## Account book sharing

`ACCOUNT_BOOK_SHARING_ENABLED` defaults to `false`. It controls creation and
acceptance of invitation links. Role enforcement, leaving, revocation and
cancellation remain active when invitations are off. Set the variable to `true`
locally to try invitations. E2E builds enable them for test users.

1. Before the first deployment, back up the database and check for books that
   need an explicit ownership decision.

   ```sql
   SELECT b.id, count(l."userId") AS links
   FROM "AccountBook" b
   LEFT JOIN "UserAccountBookLink" l ON l."accountBookId" = b.id
   GROUP BY b.id HAVING count(l."userId") <> 1;
   ```

2. A sole link becomes the Owner. Stop if a real book has no clear owner. For
   existing synthetic books with several links, take the old app offline before
   migrating. Map each reviewed sample book ID to the app user ID of the first
   configured tester. Verify that the tester is already linked. Set the
   following database parameter on the isolated staging or preview database for
   the migration connection, replacing the example IDs.

   ```sql
   ALTER DATABASE staging SET cashfolio.staging_book_owners =
     '{"sample-book-id":"tester-user-id"}';
   ```

   Use a fresh migration connection. The migration retains the remaining links
   as Viewers. Missing or invalid mappings for ambiguous books abort the
   transaction. Reset the parameter after migration with
   `ALTER DATABASE staging RESET cashfolio.staging_book_owners`. The manual seed
   workflow is separate and replaces data.

3. Deploy with invitations off. Fly runs the migration before all web instances
   have been replaced. Old code treats every member as an editor. Verify every
   serving instance enforces roles before restoring traffic to shared samples or
   allowing new shares. Check existing Owner access and a denied Viewer write.
4. Set the GitHub environment variable `ACCOUNT_BOOK_SHARING_ENABLED=true` and
   redeploy the same version. Verify a one-time acceptance, a report, and a
   revocation. Registration settings stay unchanged. An invitation alone cannot
   create an identity in a sign-in-only environment.
5. To pause invitations, disable the variable and redeploy. Once Viewer links
   exist, only roll back to a release that enforces book roles.

## Fly release migrations

Fly deployments keep using `release_command` for Prisma migrations so migrations
run from the same image before app Machines update. The Docker runtime image is
still intentionally slim: it copies Nitro `.output` plus a minimal Prisma
migration payload, not the full repository or workspace install.

## Balance account type cutover

The `20261024120000_unify_balance_account_types` migration is incompatible with
application images whose generated Prisma client expects `ASSET`/`LIABILITY`.
Fly runs release migrations before replacing web Machines, so an ordinary
automatic deployment can temporarily leave old Machines serving requests against
the new enum. Account reads and writes can fail between the migration committing
and replacement completing. This temporary interruption is accepted for this
release: the existing automatic deployment flow remains supported without an
additional approval gate, traffic blocking, or stopping old Machines beforehand.
Operators may optionally block traffic, stop Machines, and pause
database-writing jobs to manage the interruption within a maintenance window.

1. Build and validate the new immutable image. Record the previous image and
   take a database backup with a verified restoration procedure.
2. Deploy through the existing workflow. The new image's migration release
   command maps account/group types to `BALANCE`, preserves financial records,
   recreates the asset-class constraint and system-account indexes, and rotates
   book cache revisions in one transaction. Fly then replaces the web Machines.
   New environments can apply the full migration history normally.
3. Verify migration and replacement success, with all web Machines running the
   new image. Check account/category lists, signed bank and credit-card
   balances, opening-balance edits, imports, Gain/Loss, and Dashboard/History
   totals. Net worth and booking values must match the pre-cutover results using
   the same valuations. Verify account creation stores `BALANCE` and system
   Gain/Loss seeding still works.
4. Previously open browser tabs must reload; old mutation types are
   intentionally rejected. Retry requests or database-writing jobs that failed
   during the interruption using the new image. If traffic or jobs were
   optionally paused, resume them after replacement completes.

If migration fails before commit, inspect Prisma's migration status. Verify that
the transaction rolled back and resolve the cause; then run
`prisma migrate resolve --rolled-back 20261024120000_unify_balance_account_types`
using the new image's migration tooling before retrying its release command. If
the migration commits but Machine replacement fails, application errors can
continue until recovery completes. Finish or retry deployment using the new
image; restarting or rolling back to the old image cannot restore compatibility
with the migrated database. Database rollback requires stopping all writers and
restoring the verified pre-cutover database backup together with the previous
image, accounting for any post-cutover writes. There is no automatic reverse
migration because the original permanent classification has been removed. Cache
revisions are restored with the database backup.

The accepted interruption does not change backup, verification, or rollback
requirements. No additional deployment gate is required for this migration.

## Manual database seed

The seed CLI lives inside `cashfolio-app2` because it is an app-specific
deployment task that uses the app’s generated Prisma client and accounting
conventions. This avoids making `tools/cli` depend on application internals. If
both projects later need it, extract an independent workspace package for shared
use.

All environments use the migration-only Fly release command. Dataset replacement
runs only through the **Seed Database** workflow: select `main` for staging or
an open same-repository PR's branch for its existing preview. There is no daily
staging refresh.

The job shares the app deployment concurrency group, resolves the expected Neon
branch using read-only API requests, warms the app, and runs its deployed seed
bundle over Fly SSH. The `--manual` command reads expected project/branch IDs
and configured tester IDs from JSON on stdin. It uses the app's existing
`DATABASE_URL`, verifies the expected server identity, and replaces data in a
transaction. Production and unknown app environments are rejected. No build,
migration, deployment, or Neon resource creation occurs during the seed job.

`pnpm build:staging-seed` uses an independent Vite SSR configuration with
bundled dependencies to produce `dist/staging-seed/seed.mjs` and its dynamic
query compiler chunks. Docker builds this after Prisma generation and copies the
entire output directory into the release payload; the seed does not need a
workspace install in the runtime image. Keep generated chunks beside the entry
point.

See
[Synthetic staging and preview data](../../../docs/staging-database-refresh.md)
for workflow configuration, tester access, replacement behavior, and rollout.
Deploy the updated bundle before the first manual seed; older images reject the
new command without modifying data.

## Preview resource cleanup

Closed-PR preview resource cleanup is documented in
[Preview cleanup](../../../docs/preview-cleanup.md), including hourly recovery,
manual dry runs, and the deployment/cleanup lock.

## Provider usage cleanup

`pnpm --filter cashfolio-app2 build:provider-usage-cleanup` builds the
independent Node 26 payload at `dist/provider-usage-cleanup/cleanup.mjs`. Docker
copies the whole directory, including query compiler chunks, following the
staging-seed packaging pattern. The command requires only the app's
`DATABASE_URL`, creates its own Prisma client, and disconnects it on success or
failure. It does not start the web server or require authentication, Redis, or
valuation API secrets. After building,
`pnpm --filter cashfolio-app2 cleanup:provider-usage` executes it against the
configured database; this is a destructive retention operation.

Each database operation retains a maximum 30-second budget. Transaction
acquisition includes opening the PostgreSQL connection and `BEGIN`, so it may
use up to 20 seconds (matching the driver's connection timeout), reserving the
remaining budget for the transaction. Smaller remaining budgets reduce both
limits. A one-second acquisition limit can reject a cold remote database before
cleanup reaches its first table-size query. Statement and lock timeouts remain
transaction-local, and previously committed batches survive later failures.

`.github/workflows/cleanup-provider-usage.yml` runs daily at 03:43 UTC on the
default branch. Manual dispatch on `main` selects `prod`, `staging`, or `both`.
Scheduled runs target both; PR previews are excluded. Runs are serialized per
environment without cancelling active cleanup. The workflow uses the existing
`prod-cashfolio-app` / `staging-cashfolio-app` environments, `FLY_APP` and
`FLY_PRIMARY_REGION` variables, and `FLY_API_TOKEN` secret. No database
connection string is copied into GitHub Actions.

The Node 26 runner `scripts/run-provider-usage-cleanup.ts` resolves the
immutable image digest from the deployed `app` process Machines. Mixed web
images fail clearly, so rerun after deployment finishes. It uses the Fly
Machines API to launch a temporary Machine in that app, inheriting the app's
database secret. Creation sets `skip_launch: false`, letting Fly prepare the
image and start the Machine asynchronously. The runner polls through image
preparation and startup; it does not issue a separate start request that could
race image preparation. The Machine has one shared CPU, 512 MB RAM, no HTTP
services, and no restart. Its command overrides the web-server entrypoint. An
eight-minute runner budget allows startup, the five-minute cleanup budget, and
log delivery. The runner checks the process exit event, not merely a stopped
state. Fly uses `-1` for no terminating signal; only positive host or guest
signal numbers indicate signal termination. Success still requires zero host and
guest exit codes (which Fly may omit), no OOM or requested stop, and completed
cleanup metrics. It destroys the Machine after success, and attempts stop plus
force-destruction after failure, timeout, or cancellation. Lost creation
responses are recovered by unique name. An API outage can prevent destruction; a
visible workflow failure then requires an operator to inspect/remove any
`provider-usage-cleanup-*` Machine.

Both production and staging must deploy an image containing this payload before
the workflow can succeed. Older images fail visibly; there is no fallback to a
different image or a GitHub-hosted database connection. Review GitHub Actions
logs and summaries for the UTC cutoff, deleted rows, committed batches, elapsed
milliseconds, and table-plus-index bytes. Failed runs report the last available
progress (or unavailable metrics when the command could not start) and fail the
job. New payloads also report an allowlisted failure reason, distinguishing
connection, authentication, permission, schema, transaction, query, and overall
deadline failures. Unknown errors remain `unknown`; older payloads without this
field remain supported. No connection strings, raw driver errors, or arbitrary
remote logs are printed. Machines API HTTP errors identify the method,
operation, and status without including the response body. There is no
additional notification service.

Workflow logs and summaries also include the observed host/guest exit codes,
host/guest signals, OOM flag, and requested-stop flag. These diagnostics come
from the same exit event used to classify the process result. Only safe integer
codes/signals and boolean flags are reported; numeric `0`/`1` flags are
converted to booleans. Missing or invalid fields appear as `unavailable`. Raw
Fly error strings and other event fields are excluded. A completed cleanup
status with a nonzero process exit remains a failure, including a failure while
disconnecting the database client after cleanup completes.

CI exercises the runner with mocked Fly responses and the database cleanup in a
fresh, isolated PostgreSQL database, including the bundled CLI. Run locally with
`pnpm --filter cashfolio-app2 test:provider-usage-cleanup-runner` and
`pnpm --filter cashfolio-app2 test:provider-usage-cleanup`. The latter requires
a local PostgreSQL maintenance database and defaults to port 5433; set
`PROVIDER_USAGE_CLEANUP_TEST_DATABASE_URL` to override it. The test creates and
drops only a uniquely named test database, never the application database.

See [Raw request retention](valuation-caching.md#raw-request-retention) for the
cutoff, batching, and failure semantics.

## Fly CLI version

CI pins `flyctl` to `0.4.115` across build, deployment, manual database seeding,
and preview cleanup workflows. Fly changed its public IP assignment API to
reject `org_slug`; the old `0.4.25` CLI sent that field during first deployment.
This left preview apps without public addresses even though `flyctl deploy`
returned success, and HTTP warm-up failed with `Could not resolve host`. The
upstream fix shipped in
[flyctl 0.4.97](https://github.com/superfly/flyctl/releases/tag/v0.4.97).

Rerunning a historical workflow attempt still uses its original CLI pin;
existing PRs need to incorporate the updated workflows first.

## Compiler and package-manager installation

Docker keeps Node 26 and Prisma CLI/client/adapter 7.x. The build stage uses the
pnpm version and integrity hash from `packageManager` in the
[root manifest](../../../package.json). Keep `PNPM_VERSION` in the
[Dockerfile](../Dockerfile) aligned with that version for the migration-tools
stage.

Filtered frozen installation must retain TypeScript 7's Linux platform package
and TypeScript 6's compiler API alias. Preserve the minimal release-command
payload and reviewed Prisma build-script approvals when updating the image. The
migration-tools stage copies `pnpm-workspace.yaml` into its minimal private
workspace so the same release-age and patched compatible security overrides
govern that install. Audit this payload separately from the app's lockfile.

The [Dockerfile](../Dockerfile) pins Corepack with the `COREPACK_VERSION` build
argument. Before changing this pin, check the release's publication age and
verify that it supports the pinned Node 26 image.

## Securities Discovery

Securities search and history are on demand. Deployment/warm-up performs no
Marketstack initialization, preflight or refresh, and the image contains no
catalogue worker. Existing catalogue tables and applied migrations remain
intact; no cleanup/reset is required. The additive discovery request-reason
migration uses the normal Prisma deployment path. See
[Securities](securities.md) for cache lifetimes, signed selection references and
fixture-only verification.
