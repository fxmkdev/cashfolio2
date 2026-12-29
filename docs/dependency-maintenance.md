# Dependency maintenance

## Renovate workflow

[Renovate](../renovate.json) opens PRs for the pnpm workspace, Dockerfiles, both
Compose files, GitHub Actions workflows and composite actions. Review and merge
each PR manually. Keep its title in Conventional Commits format and check CI on
the final revision.

| Update                                | When to expect a PR                                                                                                                                                    |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Routine patches and minors            | Mondays UTC, grouped by family or by application and development dependencies. Up to three routine PRs can be open at once.                                            |
| Routine majors                        | Review the migration first and approve the update in the Dependency Dashboard issue when a routine slot is available.                                                  |
| Dependabot alert with a supported fix | The first Renovate run after the fixed release is 24 hours old. Even a major fix skips dashboard approval, weekly scheduling, routine grouping and the three-PR limit. |

The
[alert defaults](https://docs.renovatebot.com/configuration-options/#vulnerabilityalerts)
clear the normal release age, so the config sets it again for security fixes.
Missing release timestamps block updates. Keep pnpm's 1440-minute policy, its
exact releaser exception and build approvals intact. Manual dashboard requests
can override scheduling and concurrency limits. Count open routine PRs before
requesting one and never force a pending release past the age check.

### Review compatibility before merging

- Keep the [Redis base image](../infra/cashfolio-redis/Dockerfile) pinned to an
  exact release and its multi-platform digest. The Dockerfile manager tracks
  `redis` under the existing 24-hour release age and manual review policy. The
  disabled `cashfolio-redis` rule covers the locally built Compose image. Check
  persistence and ACL compatibility before merging. A successful build on `main`
  updates [shared staging Redis](preview-environments.md#shared-staging-redis).
- Check the lockfile even for grouped PRs. Match Router to the version Start
  requires. Keep each AG locale package aligned with its own family and leave
  Grid's nested Charts dependencies separate. Check Storybook and Vitest peers.
- Hold Mantine at 9.7.2, including the store. Remove the group's disable rule
  only after the original Other Allocation keyboard checks pass. Review Nitro,
  Vite and its override, the TypeScript 7 and 6 aliases, `@fxmk/releaser`, pnpm
  and workspace overrides manually. Keep pnpm's integrity hash, engine, platform
  binaries and Docker argument in sync.
- Renovate checks `minimumGroupSize` only when creating a branch. A refresh can
  drop an update from an open PR. For example, republishing a Node slim image
  can put it back inside the 24-hour wait. If the dashboard shows **Group Size
  Not Met**, investigate missing releases or changed dependency locations before
  approving. Security fixes can open individually.
- On the final revision of each routine Node runtime PR, confirm that the root
  `devEngines.runtime` version and Docker's `NODE_VERSION` match. Keep both on
  Node 26. Typings update independently within 26.
- On the final revision of each routine Prisma PR, confirm that the CLI, client,
  PostgreSQL adapter and Docker's `PRISMA_VERSION` all match. Audit both the
  workspace and the separately resolved Prisma/dotenv migration tools before
  relaxing any override.

### Security monitoring and fallback

Keep Dependabot alerts and the existing Tuesday 20:00 Cashfolio
**Vulnerabilities Check** active during setup and outages. The Codex schedule is
managed separately from this repository. Each run reviews all unresolved alerts,
dashboard warnings, failed Renovate checks and compatibility issues. Inspect
current CI logs and artifacts before reproducing failures locally.

Check upstream advisories for Node, container images and OS packages,
PostgreSQL, Redis, deployment tools and Actions. Include floating image tags,
the Neon commit pin, Fly's branch reference and shared flyctl inputs. These can
need attention even when there is no version PR. Record any rebuild or
redeployment needed.

Check the dashboard, branches and open PRs for the advisory, affected paths and
fixed version before starting work and again before submitting a PR. Link
existing work and report blockers. Codex opens a fix only when Renovate cannot
handle it, including before activation. Waiting for eligibility or approval is
not a coverage gap. Report inaccessible checks and conflicts with deliberate
pins instead of weakening the policy.

### Activate and verify

1. Once the config is on `main`, have a GitHub administrator install or
   configure the [Mend Renovate app](https://github.com/apps/renovate) for
   `fxmkdev/cashfolio2`. Review its
   [permissions](https://docs.renovatebot.com/security-and-permissions/),
   especially read access to Dependabot alerts and write access to contents,
   workflows, issues and pull requests.
2. Confirm Issues, the dependency graph and Dependabot alerts are enabled. Leave
   Dependabot's automatic security PRs off to avoid competing PRs.
3. Check the Dependency Dashboard and first run logs for permission errors,
   skipped files or lockfile failures. Confirm CI runs on the first update PR.
   If Renovate stops working, keep the Tuesday check active and investigate
   missing access or failed runs.

For config changes, use Node 26 and a reviewed Renovate CLI release. Run from
the repository root with the config tracked by Git.

```sh
pnpm --package=renovate@45.54.6 dlx renovate-config-validator --strict --no-global renovate.json
LOG_LEVEL=debug pnpm dlx renovate@45.54.6 --platform=local --dry-run=extract
```

Check that all four manifests use the root lockfile, both Compose files appear,
and Docker arguments for Node, Prisma, dotenv and Corepack are extracted. The
local scan cannot verify live GitHub alerts or app permissions.

## Storybook 11 and Chromatic 19

The
[Storybook 11 migration](https://storybook.js.org/docs/releases/migration-guide)
aligns the CLI, React Vite framework, Docs and Vitest addons at
[11.1.0](https://github.com/storybookjs/storybook/releases/tag/v11.1.0).
Storybook no longer depends directly on `ws`, so the workspace no longer needs
the scoped override. The separate Docker migration tools do not depend on
Storybook. Commit the CLI-generated `.storybook/storybook.lock` alongside the
pnpm lockfile.

The
[Chromatic CLI](https://github.com/chromaui/chromatic-cli/releases/tag/v19.0.3)
and GitHub Action both use 19.0.3. We explicitly disable
[TurboSnap](https://github.com/chromaui/chromatic-cli/releases/tag/v19.0.0) to
preserve
[full snapshot eligibility](../apps/cashfolio-app2/docs/README.md#storybook-and-chromatic).

## December 27, 2026 stable refresh

The workspace uses Node 26.15.1 and keeps Node typings on 26. The named
toolchain upgrades and compatible workspace patches meet the 1440-minute minimum
release age. The only exception still names the exact project releaser pin, now
`@fxmk/releaser@0.5.8`. It was published on November 22 and also clears the
cutoff. Build and agent-skill approvals are unchanged.

| Package family                                      | Version                         |
| --------------------------------------------------- | ------------------------------- |
| Nitro / Vite                                        | 3.0.26122300 / 8.4.6            |
| TanStack Start / Router / Router ESLint plugin      | 1.170.3 / 1.172.1 / 1.163.1     |
| TypeScript / typescript6 compatibility package      | 7.1.2 / 6.0.2                   |
| ESLint / typescript-eslint / utils                  | 10.15.0 / 8.77.0 / 8.77.0       |
| Node runtime / typings                              | 26.15.1 / 26.6.12               |
| pnpm / Prettier / tsx                               | 12.31.0 / 3.10.3 / 4.23.16      |
| Playwright / Chromium                               | 1.66.1 / 161.0.8219.4           |
| Storybook / Chromatic                               | 10.6.11 / 18.15.6               |
| Vitest / coverage / browser                         | 5.1.2                           |
| MSW / Logto / PostCSS                               | 3.0.13 / 4.0.3 / 8.5.35         |
| React and React DOM / React types / DOM types       | 19.3.1 / 19.3.4 / 19.3.0        |
| Day.js / temporal-polyfill / Papa Parse / its types | 1.11.23 / 1.0.9 / 5.7.2 / 5.5.3 |
| Mantine                                             | 9.7.2                           |
| Prisma CLI / client / PostgreSQL adapter            | 7.10.1                          |
| AG Grid / AG Charts                                 | 37.0.0 / 15.0.0                 |

### Compatibility decisions

- [TanStack Start 1.170.3](https://github.com/TanStack/router/releases/tag/@tanstack%2Freact-start@1.170.3)
  requests Router 1.172.1 exactly. Keep the direct Router resolution in sync.
  See the
  [Nitro deployment checks](../apps/cashfolio-app2/docs/deployment.md#nitro-version-pin)
  for standalone authentication, assets and E2E isolation.
- [TypeScript 7.1.2](https://github.com/microsoft/TypeScript/releases/tag/v7.1.2)
  satisfies the native compiler peer that held back
  [typescript-eslint](https://github.com/typescript-eslint/typescript-eslint/releases/tag/v8.77.0).
  Its parser and utils still need the TypeScript 6 API. Keep the aliases
  described [below](#typescript-7-migration).
- [pnpm 12.31.0](https://github.com/pnpm/pnpm/releases/tag/v12.31.0) was
  published December 25 at 01:15 UTC. Keep the integrity-qualified package
  manager, engine, Docker pin and platform binaries aligned.
- [Checkout v7](https://github.com/actions/checkout/releases/tag/v7.0.0)
  restricts fork checkouts under `pull_request_target` and `workflow_run`. These
  workflows use neither trigger. Keep full history for versioning and the
  existing workflow permissions. Browser jobs install Chromium through
  [Playwright](https://github.com/microsoft/playwright/releases/tag/v1.66.1).
- The latest Mantine 9.7 patch is still 9.7.5, which failed the Other Allocation
  keyboard test in November. Keep all seven direct packages and the store at
  9.7.2 until the original Tab and arrow-key assertions pass.

### Security overrides and verification

Prefer compatible upstream versions. Remove overrides only after checking the
workspace lockfile and the independent Docker migration-tools resolution.

- Neither graph contains Hono, its Node server, Undici, Rollup or minimatch 9.
  Their old overrides are gone. The two unused range overrides for
  brace-expansion and baseline-browser-mapping are also gone. The workspace
  resolves 5.1.6 and 2.11.46 respectively. TanStack now resolves Seroval 1.9.10
  without a global pin.
- Keep the scoped `@prisma/config>effect` override at 3.22.6. Prisma 7.10.1
  still requests 3.20.0, affected by
  [GHSA-7589-6fvf-x4pw](https://github.com/advisories/GHSA-7589-6fvf-x4pw).
  Recheck both graphs, configuration loading, generation, validation and offline
  migration SQL before removing it.
- PostCSS 8.5.35 retains the patched `postcss-selector-parser` 7.2.1 from the
  [security updates](#nodejs-and-postcss-security-updates). The workspace and
  the separate Prisma 7.10.1 and dotenv 18.0.10 migration lockfile both audited
  cleanly.

Before the rebase, local checks on Node 26.13.1 passed for frozen workspace and
filtered app installs, all three typechecks, compiler API imports, Prisma
generation, schema validation, offline SQL generation, app and workflow lint,
runtime cycles, 431 focused app tests, 16 CLI tests and 7 contracts tests.

On Node 26.15.1, the frozen workspace install, nested PostCSS selector check,
root typecheck, three workflow tests and workflow lint passed. Use the final CI
revision for the full application and deployment checks.

## Node.js and PostCSS security updates

### Runtime image package manager

The final application image removes the base image's global npm and npx. Build
and migration-tools stages retain npm for the pinned Corepack bootstrap. Runtime
startup invokes Node directly, and release migrations use the independently
installed `/app/node_modules/.bin/prisma` fallback; neither requires npm.

A December 29 scan of the deployed app image found 29 npm-bundled dependency
findings (23 high and 6 moderate) under `/usr/local/lib/node_modules/npm`, outside
the workspace lockfile and overrides. Removing this unused runtime tooling
eliminates that dependency surface without altering application dependencies,
Prisma/dotenv versions, or release-age/build approvals. Debian findings without
supported fixes remain separate from these JavaScript package findings. Verify
the final image and migration CLI through CI and a scan of the resulting digest.

The managed Node.js range is `^26.15.1` and the lockfile and Docker image use
26.15.1. This release fixes the critical `JSON.parse` vulnerability
[CVE-2026-143945](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability).
Rebuild and redeploy containers to pick up the patched runtime.

The lockfile updates `postcss-selector-parser` from 7.1.6 to 7.2.1 to address
[GHSA-67xj-gfww-g738](https://github.com/advisories/GHSA-67xj-gfww-g738). The
existing `postcss-nested` range accepts this version without an override.

## November 21 stable refresh

Registry publication timestamps were checked against the unchanged 1440-minute
release-age policy at 2026-11-21 21:23 UTC. All selected stable releases meet
that threshold. Among the newest selections, Storybook 10.6.8 was published on
November 20 around 08:14–08:22 UTC, and baseline-browser-mapping 2.11.39 on
November 19 at 22:04 UTC. pnpm 12.22.0 was published on November 17 at 20:01
UTC. Resolution and frozen installation pass pnpm's supply-chain policy checks.
No release-age exceptions, build approvals, agent-skill approvals, or
experimental installation settings were added.

typescript-eslint and its directly pinned utils package update together to
8.72.2, published on November 9. Version 8.73.0 is deferred because its parser
requires the native compiler peer
`>=7.1.0-dev.20261009.1 || >=7.1.0-beta <7.1.0-dev`, which excludes the retained
stable TypeScript 7.0.2 alias. The selected lockfile has no peer dependency
issues. TanStack Start 1.169.7 requests Router 1.170.46, matching the direct
Router update; its optional Rsbuild peer is not installed.

Mantine's initially eligible 9.8.2 update is deferred after browser verification
found that normal Tab navigation could no longer enter the Other Allocation grid
inside its modal. Controlled runs with the other refreshed dependencies retained
reproduce the failure on Mantine 9.7.3, 9.7.5, and 9.8.2, while 9.7.1 and 9.7.2
pass the original Tab/arrow-key assertions. All seven direct Mantine packages
and the transitive store use 9.7.2, published on October 11. No private Grid
module imports, broader module bundles, focus-trap overrides, or weakened
keyboard assertions are introduced. Revisit the newer Mantine versions after
this modal/grid focus regression is resolved.

Exact declarations and caret ranges retain their existing styles. Node 26.13.1
is aligned between the managed runtime and Docker; Node engines and CI remain on
major 26. pnpm's integrity-qualified package-manager declaration, engine,
platform lock entries, and Docker pin agree on 12.22.0. Docker's migration tools
use Prisma 7.10.1 and dotenv 18.0.10 with the same workspace override policy.
Corepack remains 0.36.0. macOS and Linux native compiler entries remain present.
Redis server and PostgreSQL image tags are unchanged.

Existing security override targets receive eligible same-major updates while
their selectors retain their scope. These include Babel 7.29.13, Effect 3.22.5,
Hono 4.13.19, Hono Node server 1.19.19, glob 14.0.6, minimatch 11.0.9, Rollup
4.68.7, Seroval 1.8.2, ws 8.23.0, tar 7.5.23, undici 7.30.2, Vite 8.3.8,
brace-expansion 5.0.13, browserslist 4.29.6, baseline-browser-mapping 2.11.39,
and mysql2 3.24.6.

Local verification on managed Node 26.13.1 / pnpm 12.22.0 passed workspace and
filtered-app frozen installations, native TypeScript 7.0.2 version checks in all
three packages, TypeScript 6 API imports in app and CLI, all three typechecks,
app lint and runtime-cycle checks, CLI startup help, formatting of the edited
manifests/policy/notes, and `git diff --check`. The generated lockfile retains
pnpm's serialization. Prisma configuration loading, client generation without
`DATABASE_URL`, schema validation with a dummy PostgreSQL URL, and offline
migration SQL generation also passed without a database connection or schema
change. All 7 contracts tests, all 16 CLI tests, and 579 focused app tests
across 41 files passed. App coverage included authentication and MSW
interception, grid behavior, chart options, CSV parsing, Temporal date/reporting
logic, and custom ESLint rules.

After rebasing onto main's Securities search feature, Prisma generation, app
typecheck, lint, and runtime-cycle checks passed again. The expanded focused
run, including Securities search regressions, passed all 696 tests across 55
files.

The subsequent self-review rebases onto main's Securities mobile viewport fix
and addresses additional browser failures. Report grouping and chart-type
selectors use the existing `useHydrated` guard so clicks cannot be lost before
their lazy boundary hydrates; the segmented-control E2E helper waits for the
radio input itself to be enabled before clicking its label. A delayed-script E2E
regression checks the disabled SSR state and the first grouping/chart-type
selection after hydration. Hierarchy stories wait for animated grid rows and
hover actions to become visible while retaining their existing assertions.
Storybook failure uploads explicitly include hidden files under `.vitest`,
preserving screenshots for future CI investigations. App typecheck, scoped
ESLint, workflow lint, and all 26 focused Storybook tests across four files pass
with these fixes. The selected family has no peer dependency issues, and the
workspace audit still reports zero findings. Full browser and database-backed
verification, including the delayed-script E2E regression, remains assigned to
final-revision CI.

The workspace audit reports zero findings before and after the refresh. A
separate lockfile-only resolution and audit of Docker's Prisma 7.10.1 / dotenv
18.0.10 migration payload also reports zero findings and resolves Effect 3.22.5
and deepmerge-ts 8.0.2. This verifies its independent dependency graph rather
than a Docker build. Production/Docker builds, full coverage, database-backed
integration, E2E, browser Temporal checks, and full Storybook verification
remain assigned to final-revision CI; no CI results are claimed for this local
refresh.

## Remaining audit findings

Historical verification on 2026-11-21 before the scoped Effect update reported
one high finding, GHSA-7589-6fvf-x4pw, through
`prisma@7.10.0 > @prisma/config@7.10.0 > effect@3.20.0`. After the update,
`pnpm audit --json` reports zero findings across all severities. A separate
lockfile-only resolution and audit of the Docker migration-tool dependencies
(`prisma@7.10.0` and `dotenv@18.0.6`) with the copied workspace policy and pnpm
12.16.1 also reports zero findings and resolves Effect 3.22.4. This checks the
independent dependency graph; it is not a Docker build or database test.

Historical verification on 2026-10-31, after the Storybook, Zod, and fast-uri
security updates, reported four moderate findings: two in Seroval, one in
minimatch, and one in glob. There were no high, critical, or low findings. Those
packages were outside the focused Zod/fast-uri update; those counts describe the
dependency graph at that time.

Historical verification on 2026-10-10 reported no findings after the scoped
Prisma override and removal of the Storybook runner. Runner removal eliminated
the previously reported moderate `sprintf-js` advisory. The separate Docker
release-migration payload audit also reported no findings at that time after
adopting the reviewed workspace release-age, build-script, and security override
policy, resolving its earlier `deepmerge-ts` and `mysql2` findings. Those
earlier counts do not describe the current dependency graph.

These counts describe the dependency audit, not an assessment of reachability in
the running application. Re-run the audit when updating dependencies because
advisories and published fixes can change.

## October refresh verification

Prisma generation, app typecheck/lint/format, all 994 unit tests, the coverage
ratchet, production build, Storybook build and all 89 interaction tests, and all
44 application E2E tests passed. The CLI typecheck, all 11 CLI tests, and
startup help passed. Frozen-lockfile installation and workflow lint also passed.
The coverage baseline was not lowered.

Synthetic dotenv checks covered file loading, existing environment-variable
precedence, Prisma generation without a database URL, and rejection of migration
configuration without a URL. A Redis client connected and issued a TimeSeries
command using the app's existing RESP2 settings.

Production-mode Logto checks verified a real provider authorization redirect
with PKCE/state and a secure cookie, invalid-callback rejection, and same-origin
sign-out clearing encrypted session data. A full authenticated sign-in/callback/
sign-out session in preview was not completed because interactive login
credentials were unavailable; the E2E authentication bypass does not cover it.

The scoped `deepmerge-ts` follow-up passed frozen-lockfile installation, Prisma
configuration loading with and without a database URL, client generation, schema
validation, and migration SQL generation without a database connection. App
typecheck, lint, formatting, all 994 unit tests, the production build, and CLI
typecheck also passed. Database-backed migrations and application E2E tests
remain part of the CI gate.

## AG Grid 37 migration

Upgrade `ag-grid-enterprise` and `ag-grid-react` together. Pin
`@ag-grid-community/locale` to the exact Grid release. Check that the lockfile
also resolves `ag-grid-community` and `ag-stack` to the same version. With
37.0.0, both `ag-charts-types` and the optional Charts packages resolve to
15.0.0 alongside the standalone charts. The Charts 14 entries are gone. Keep the
selective modules in `src/ag-grid-modules.ts` and development-only validation.
Cashfolio does not use Integrated Charts or grid sparklines.

The
[Grid 37 migration guide](https://www.ag-grid.com/react-data-grid/upgrading-to-ag-grid-37/)
changes row selection, filter focus and tooltips. Verify that Space and
Shift+Space still work from ordinary cells without making row clicks select
transactions. In security search, clicking the selected listing again should
keep its details open. Check the comparison dropdown receives focus before the
filter value and that English and German filter labels include the column name.
Compare pinned cells, totals and pointer tooltips in both color schemes.

## AG Charts 15 migration

Update `ag-charts-community`, `ag-charts-enterprise`, `ag-charts-react`, and
`ag-charts-locale` together. All four resolve to 15.0.0. Keep the locale package
at the exact version used by Community. Check Grid's optional dependencies and
types against these versions when upgrading either library.

The
[AG Charts 15 migration guide](https://www.ag-grid.com/charts/react/upgrade-to-ag-charts-15/)
moves donuts to `AgStandaloneChartOptions`. Keep the individual series and
feature modules in `src/ag-chart-modules.ts`. Donuts now use the standalone
module already registered for Sankey, so the app no longer needs the polar
module.

When upgrading, compare Report and History in light and dark themes on both wide
and narrow screens. Check donut percentages, long Sankey labels, hover contrast,
and the shared tooltip for two or three Cartesian series. In History, check that
the rolling average appears alongside the period value and that German range
controls, legend toggles, and zoom still work.

## AG Charts 14 migration

The three standalone Charts packages (`ag-charts-community`,
`ag-charts-enterprise`, and `ag-charts-react`) use `^14.2.0` and resolve to
14.2.0. Registry metadata checked on 2026-10-09 identified it as the latest
stable release, published on 2026-09-16, beyond pnpm 11's default one-day
release-age threshold. The policy and existing exceptions remain unchanged. The
subsequent AG Grid 36 migration is documented below; the app continues to use
standalone Charts, without integrated Grid chart modules.

The
[official v14 migration guide](https://www.ag-grid.com/charts/react/upgrade-to-ag-charts-14/)
changes waterfall aggregate callbacks: totals/subtotals have undefined source
data. Contribution tooltips use `itemType` to select the heading and amount from
the existing model. Gains/losses tooltips use the model total, and aggregate
double-clicks are ignored while ordinary-node drilldowns remain. Total styling
belongs under `item.total`; removing unsupported top-level `total`, `subtotal`,
and `itemStyler` options eliminates their runtime warnings and makes the
configured blue aggregate bars visible. The selective registry now includes
`CrossLinesModule` for report/history zero lines and the current history period
band.

Numeric axis labels pass bigint values directly to `Intl.NumberFormat`. History
zoom boundaries support v14 grouped/bigint values, converting only safe
timestamp integers at the display boundary. Decimal calculations, currency
conversions, user-locale formatting, enterprise modules, and license
configuration retain their existing behavior. The admin valuation-cache chart's
widened time/numeric formatter types are also compatible.

The app accepts v14's font, focus, and tooltip defaults alongside its explicit
themes. Before/after report captures cover positive and negative returns, empty
expenses, fully convertible and partial mixed-currency data, light/dark themes,
and 1280px/390px widths. Inspection confirmed the blue aggregate bars, visible
zero lines, changed label spacing/sector-label placement, correct aggregate
tooltip values, and no horizontal overflow. Application captures also cover
allocation/breakdown donut and bar modes, single-node gains/losses, history
area/bar/line combinations, account scopes, and monthly/yearly modes. The same
history scenarios were captured against Charts 13.3.1 for comparison. Manual
interaction checks confirmed legend toggling, navigator keyboard changes, All
range reset, hover tooltips, and cumulative rebasing to zero over a recent range
with no flows. Explicit range-button colors still match Mantine. The history
range-button DOM fallback remains necessary: v14 exposes no public active-button
selection option. E2E checks confirm monthly 1Y and yearly 5Y buttons are
active.

App typecheck, lint, formatting, all 1002 unit tests, the unchanged coverage
ratchet, production build, Storybook build and all 89 interaction tests, and all
48 application E2E tests passed. E2E uses a dedicated database and isolated
ports. Regression tests cover undefined aggregate data, negative/zero amounts,
aggregate clicks, ordinary-node drilldowns, and bigint/grouped zoom boundaries.
Browser diagnostics are retained with the chart E2E artifacts; no new AG Charts
option warnings or uncaught errors occurred. Existing trial-license warnings
remain visible. Build directive/deprecation warnings also occur in the Charts 13
baseline. Application E2E server logs include requests aborted during page
navigation; the stack traces originate in HTTP connection-close handlers,
without browser chart errors or failed tests. Production license credentials
were unavailable, so preserving the existing enterprise/trial behavior does not
verify licensed-production rendering. The admin cache chart was typechecked;
populated Redis-cache rendering was not exercised in this local run.

Frozen-lockfile installation passed. The Charts update added no audit findings:
the original baseline had one high `deepmerge-ts` and one moderate `sprintf-js`
finding. Incorporating main's scoped Prisma security fix removes the high
finding; the final audit retains only the moderate `sprintf-js` finding above.
Node 24, Prisma 7, the Nitro pin, schema, and coverage baseline are unchanged.

## AG Grid 36 migration

AG Grid Enterprise and React use `^36.2.0`, with Community and the new
`ag-stack` resolved to the same version. Version 36.2.0 was published on
2026-09-16 and meets pnpm 11's default 1440-minute release age. No release-age
exception was added. The migration follows the official
[AG Grid 36 guide](https://www.ag-grid.com/react-data-grid/upgrading-to-ag-grid-36/)
and the 36.1/36.2 guides.

Cashfolio uses standalone AG Charts, not Integrated Charts or grid sparklines.
The three direct Charts packages preserve main's `^14.2.0` baseline from the
separately merged Charts migration (#349). Grid's optional Charts dependencies
and `ag-charts-types` also resolve to 14.2.0, removing the old optional Charts
13 graph. No Charts application migration is duplicated here. A future
Integrated Charts feature would require registration of compatible Charts
modules. The Nitro pin, scoped H3 override, Prisma 7, Node 24 typings, and
coverage baseline remain unchanged.

The new DOM places pinned cells inside each row and uses a unified scrolling
viewport. E2E row locators target `.ag-grid-scrolling-container > .ag-row`;
pinned action and selection helpers stay scoped to the supplied row. The detail
grid's minimum-height override targets the new scrolling wrapper and container.
The transaction editor uses the 36.2 `tooltip` callback API. Development
validation keeps full console diagnostics with its diagnostic overlay disabled;
Storybook uses the application's selective module registration too.

Migration verification passed on Node 24.21.0 / pnpm 11.28.5: app typecheck,
lint, formatting, all 1002 unit tests, the unchanged coverage ratchet,
production build, Storybook build, all 93 Storybook tests, and frozen-lockfile
installation. The complete 51-test application E2E run includes the offscreen
ledger scroll-and-flash scenario and the Charts compatibility coverage merged
into main. Desktop/mobile light/dark screenshots and browser checks covered
pinned cells and totals without runtime errors. History and report E2E tests
verified the standalone charts. After incorporating the security fix merged into
main, audit reports one moderate (`sprintf-js`) finding, with no high or
critical findings.

An additional application development-mode smoke check was blocked by the
unchanged Vite configuration: TanStack Start requires `/@react-refresh`, but no
React Refresh plugin is configured. Production and built Storybook checks
passed. The optional Storybook development server also reported unresolved `@/`
aliases during dependency pre-bundling; its built version passed every
interaction test. These tooling issues are outside this Grid migration. Existing
Enterprise missing-license warnings remain; no licensing configuration was
changed.

## Vitest 5 migration

The unit and Storybook configs explicitly preserve `clearMocks: false`; reset
and restore defaults remain unchanged. File-based projects retain independent
Vite plugins, aliases, setup files, and test discovery rather than relying on
Vitest 5's changed inline-project inheritance default. Review hoisted mocks for
top-level placement and await asynchronous assertions; assertions and the
coverage baseline must not be weakened. Unit coverage still uses `coverage/`,
while Storybook uses `coverage-storybook/`. Browser failure artifacts now use
`.vitest/` and are uploaded by the existing CI artifact action.

The initial migration retained MSW 2.15.0 because `@vitest/mocker@5.0.3`
declared the MSW 2 peer range `^2.4.9`. The subsequent upgrade below removes
that constraint.

Vitest 5 reports the same covered-file, branch, and function inventory. It
counts four fewer total statements/lines across the generated Prisma namespace
and `unit-format.ts`. After rebasing onto the merged Storybook migration, the
2026-10-10 local Node 24.21.0 run passed all 1000 unit tests and covered all 256
files: statements 73.00% (6128/8394), branches 65.04% (3922/6030), functions
70.33% (1425/2026), and lines 73.86% (5962/8072). The committed coverage
baseline remains unchanged and its ratchet passes; no exclusions or assertions
were weakened.

## MSW 3 and Vitest 5.0.5 follow-up

MSW 3.0.3 and the published Vitest 5 family packages move together to Vitest
5.0.5, whose mocker supports `msw: ^2.4.9 || ^3.0.0`. Direct dependency ranges
retain carets, and the lockfile aligns browser, UI, mocker, spy, pretty-format,
and utils packages on 5.0.5. There is no published `@vitest/runner@5.0.5`;
Storybook's optional runner peer stays on compatible 4.1.11. Storybook's pinned
internal Vitest 3 dependencies remain unchanged.

The E2E valuation mocks import HTTP helpers from `msw/http` and retain
`setupServer` from `msw/node`. Their custom `onUnhandledFrame` callback narrows
HTTP frames using `HttpNetworkFrame` before inspecting `frame.data.request`.
Unmatched provider requests produce a local error response, while unrelated HTTP
requests and WebSocket connections retain bypass behavior. Initialization
remains synchronous, E2E-only, and idempotent, with process-exit cleanup.

The Logto session test provider also imports `http` from `msw/http` and uses
`onUnhandledFrame: "error"` to reject unmatched traffic. Its regression test
verifies an unmatched request cannot reach a local destination server.

Nitro traces the full `@mswjs/interceptors` package to preserve its relative
`llhttp/llhttp.wasm` asset in the standalone server output. See the app's
[runtime asset notes](../apps/cashfolio-app2/docs/deployment.md#msw-runtime-assets).

Node 26, the TypeScript compatibility alias, package-manager policies, and the
coverage baseline remain unchanged. Focused regression tests exercise actual
HTTP interception, deterministic provider responses, no-data cases, unmatched
provider failures, unrelated local traffic, and activation/cleanup behavior.
Full coverage, Storybook interactions, production builds, and application E2E
remain CI checks.

## TypeScript 7 migration

The root workflow scripts, app, CLI and book-cache contracts use native `tsc`
through `@typescript/native`, an alias of `typescript@^7.1.2`. The app and CLI
also install `typescript` as an alias of `@typescript/typescript6@^6.0.2`. This
wrapper resolves TypeScript 6.0.3 in the lockfile. It exposes `tsc6` and the
TypeScript 6 compiler API for ESLint and other tooling that imports
`typescript`. Storybook 11 uses the same alias for server-side prop extraction.
Keep the alias until all consumers support the native compiler API.

Verify `pnpm --filter cashfolio-app2 exec tsc --version` and
`pnpm --filter cli exec tsc --version` report 7.x, while importing `typescript`
reports 6.x. Use `tsc6` for compatibility comparisons; it must not replace the
native typecheck commands. Native compiler platform packages must remain in the
lockfile for macOS development and Linux Docker/CI builds.

## pnpm 12 migration

The initial migration pinned pnpm 12.11.1 in packageManager (with registry
SHA-512 integrity), engines, and the Docker migration-tools stage. Published on
October 9 at 12:22 UTC, it passed the one-day release-age threshold when
rechecked on October 10 before the final review. pnpm 12.11.2 was too new then.
Keep `minimumReleaseAge: 1440`, the narrow exception for the current
`@fxmk/releaser` pin and the reviewed `allowBuilds` entries.

The stable default installation mode is retained. Review pnpm 12's workspace
setting validation, engine enforcement, cyclic peer resolution, platform binary
installation, and Corepack bootstrap when changing these files. Existing
lockfiles remain supported, but re-resolution can rewrite cyclic peer variants.
Use `--frozen-lockfile` without a boolean argument and `--no-frozen-lockfile`
when explicitly disabling it. Verify both workspace and filtered Docker
installation; do not broadly enable dependency build scripts.

The 12.11 release adds dependency permissions and approved agent-skill links.
Cashfolio retains its existing `allowBuilds` policy; no broader permissions,
agent-skill approvals, Rust toolchain management, or experimental linker modes
are enabled. The existing Node 24 runtime pin remains locked during resolution.

The lockfile adds a separate pnpm/platform-binary document. The application lock
document remains byte-for-byte identical to the validated TypeScript stage; no
application dependency versions changed during the package-manager migration.
Repeat resolution and frozen installation must preserve this result. See the
[official pnpm 12 migration differences](https://pnpm.io/blog/whats-different-in-pnpm-12)
and
[pnpm 12.11.0 release notes](https://github.com/pnpm/pnpm/releases/tag/v12.11.0),
and
[pnpm 12.11.1 patch notes](https://github.com/pnpm/pnpm/releases/tag/v12.11.1).

## October 31 Zod and fast-uri security update

The lockfile updates compatible transitive Zod resolutions from 4.6.5 to 4.6.7
without adding a direct application dependency or a Zod override. This patches
the collection-validation resource exhaustion advisory
[GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).

The existing `ajv>fast-uri` override moves from 3.1.8 to 3.1.9, patching
[GHSA-w74x-v6f9-j3xg](https://github.com/advisories/GHSA-w74x-v6f9-j3xg),
[GHSA-xhq7-xmqj-769h](https://github.com/advisories/GHSA-xhq7-xmqj-769h),
[GHSA-wjr9-j795-jxcr](https://github.com/advisories/GHSA-wjr9-j795-jxcr), and
[GHSA-333x-w4r6-6crp](https://github.com/advisories/GHSA-333x-w4r6-6crp).
Docker's release-migration payload continues to consume the same workspace
override policy. No other package versions, direct dependency declarations,
build approvals, or release-age exceptions change; the 1440-minute release-age
policy remains enforced.

The before/after workspace audits remove all five targeted advisory IDs without
adding findings. Counts change from one high, six moderate, and two low to four
moderate findings, affecting unchanged Seroval, minimatch, and glob packages.
These are dependency-audit results, not a production-reachability assessment.

Local verification on Node 26.13.0 / pnpm 12.16.1 passed frozen-lockfile
installation, Prisma generation, the app typecheck and ESLint, changed-file
formatting, and `git diff --check`. Builds, coverage, database integration,
Storybook browser tests, and E2E remain assigned to final-revision CI.

## October 31 Storybook security update

Storybook, addon-docs, addon-vitest, and react-vite now require `^10.6.2`. The
lockfile aligns all seven versioned Storybook packages at 10.6.2 without
changing unrelated package versions. This patches
[GHSA-f2ph-cmg5-wxc8](https://github.com/storybookjs/storybook/security/advisories/GHSA-f2ph-cmg5-wxc8)
and
[GHSA-px85-f4q5-jh77](https://github.com/storybookjs/storybook/security/advisories/GHSA-px85-f4q5-jh77).
Affected development servers can allow unauthorized project-file changes from
malicious websites or local-network clients, potentially leading to code
execution with the developer's permissions. Built, published Storybooks are not
affected by these development-server advisories.

The patched release restricts development-server iframe embedding and preview
messaging across origins. Keep those security defaults; no insecure
compatibility flags are enabled. The existing local Storybook workflow, Vitest
5.0.5 integration, and static Chromatic publishing configuration are retained.
See the
[10.6.2 release notes](https://github.com/storybookjs/storybook/releases/tag/v10.6.2).

The before/after dependency audits remove both Storybook advisory IDs and their
four package findings: critical findings fall from two to zero and high findings
from three to one. The remaining one high, six moderate, and two low findings
affect unchanged Zod, fast-uri, Seroval, minimatch, and glob packages; this is
not a clean audit or a production-reachability assessment.

Local verification on Node 26.13.0 / pnpm 12.16.1 passed Prisma generation, the
app typecheck, changed-file formatting, and frozen-lockfile installation.
Storybook builds/browser tests, production builds, coverage, database
integration, and E2E remain assigned to final-revision CI.

## October 28 tooling follow-up

The focused follow-up upgrades pnpm to 12.16.1, ESLint to 10.13.0,
typescript-eslint and its directly pinned utils package to 8.72.1, Chromatic to
18.13.3, and Tabler React icons to 3.50.0. The root engine and
integrity-qualified package-manager pin, Docker migration-tools version, and
lockfile agree on pnpm 12.16.1. The package-manager platform entries remain
available for macOS and Linux.

pnpm 12.16.1 was published on October 27 at 15:28 UTC and exceeds the existing
1440-minute release-age threshold. The build approvals, security overrides, and
narrow releaser exception are preserved. Only the selected direct packages and
their required dependency/peer entries change; TanStack Start remains deferred.
MSW is upgraded in the subsequent follow-up above. Node 24 and the native
TypeScript 7 / TypeScript 6 API aliases remain in place.

Local verification on Node 24.21.0 / pnpm 12.16.1 passed frozen-lockfile
installation, Prisma generation, app lint, app and CLI typechecks, changed-file
formatting, and Chromatic CLI startup/help. Production/Docker builds, coverage,
Storybook interactions, application E2E, and publishing remain CI checks.

The October 28 audit reports the same advisory IDs and vulnerable versions as
the freshly fetched main lockfile: two critical, three high, four moderate, and
two low findings, with none introduced or resolved by this follow-up. Findings
affect the unchanged Storybook 10.6.1, Vitest 5.0.3 browser/UI, Zod 4.6.5, and
fast-uri 3.1.8 packages. These need a separate security update; the historical
zero-finding audit below does not describe the current graph.

## Tooling migration verification

The rebased stack preserves all 89 original story IDs plus main's four Grid
stories. Current main's statement-import changes leave 1000 unit tests and 51
application E2E tests. All 1000 unit tests, 93 Storybook render/interaction
tests (including a separate coverage run), 51 E2E tests, and 11 CLI tests
passed. Prisma generation, app/CLI native typechecks, TypeScript 6 compatibility
comparisons, app lint/format, workflow lint, production and Storybook builds,
CLI startup help, and frozen-lockfile installation passed. The unit coverage
baseline is unchanged and its ratchet passes; Storybook coverage remains in a
separate directory. Desktop 1280x900 and mobile 390x844 browser dimensions,
per-story storage isolation, and awaited router initialization are asserted. The
scrolling Grid fixture is wider than the desktop viewport so its existing
horizontal-scroll assertion exercises overflow at both sizes.

Docker verification covers filtered frozen installation, the Linux native
compiler, Prisma schema validation, release migrations against a dedicated local
test database, and an HTTP 200 response from the generated production server.
Both workspace and separate migration-payload audits report zero findings. At
that stage, outdated checks listed intentionally excluded newer Node/typing,
MSW, Prisma prerelease, and Nitro beta lines, plus unrelated Chromatic updates;
these are not refreshed by this migration.

## Node 26 migration

The workspace now uses Node 26 for local development, CI, CLI tooling, and
application runtime. The managed runtime and Docker image start at Node 26.13.0
LTS; package engines require `>=26 <27`. App and CLI Node typings start at
26.6.5, with the existing 24-hour release-age policy applied during resolution.
The standalone staging-seed and provider-usage-cleanup bundles target `node26`.

The pnpm 12.16.1, Corepack 0.36.0, Prisma 7.10.0, compiler, security override,
and coverage policies are retained. Third-party GitHub Actions keep their own
embedded runtimes; workflow shell commands use the repository's Node 26 setup.
Earlier verification records in this document describe the runtime used at the
time.

Local verification on Node 26.13.0 / pnpm 12.16.1 passed frozen-lockfile
installation, Prisma generation, app and CLI typechecks, all 16 CLI tests, all
28 provider-usage-cleanup runner tests, workflow lint, and ESLint for both
changed bundle configs. Both standalone bundles built with the `node26` target,
and the staging-seed sample CSV command succeeded without database credentials.
Production Docker builds, coverage, database integration, E2E, and Storybook
verification remain assigned to CI.
