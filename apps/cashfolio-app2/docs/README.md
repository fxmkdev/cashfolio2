# cashfolio-app2 Docs

Architecture and implementation patterns for `apps/cashfolio-app2`.

- [Architecture and ownership map](architecture.md)
- [Architecture improvements](architecture-improvements.md)
- [Multi-year periods and averages on the Period page](multi-year-periods.md)
- [Module ownership and import boundaries](module-boundaries.md)
- [Routing](routing.md)
- [Server functions](server-functions.md)
- [Account list valuation and reference balances](valuation-reference-balances.md)
- [Valuation caching](valuation-caching.md)
- [Database and Prisma](database.md)
- [Prisma 8 migration assessment](prisma-8-assessment.md)
- [Deployment](deployment.md)
- [UI patterns](ui-patterns.md)
- [Adding and checking translations](translations.md)
- [Testing](testing.md)

## Storybook and Chromatic

See [Catalogue and authoring conventions](storybook.md) for sidebar
organization, regression filters, preview controls, documentation, and state
examples.

For interactive development, start Storybook in a separate terminal. The server
command keeps running until you stop it:

```bash
pnpm --filter cashfolio-app2 prisma:generate
pnpm --filter cashfolio-app2 storybook
```

The `storybook` command opens a browser on port 6006. Use `storybook:dev` to
start the same server without opening a tab, as Vitest does in watch mode.

For local development or debugging, build Storybook with:

```bash
pnpm --filter cashfolio-app2 build-storybook
```

When local verification is justified by the
[verification policy](../../../CONTRIBUTING.md#verification-policy), run browser
render/interaction tests directly; no running Storybook server is required:

```bash
pnpm --filter cashfolio-app2 test-storybook
pnpm --filter cashfolio-app2 test-storybook:coverage
```

### Storybook Coverage Guideline

- Keep Storybook **up-to-date and complete** for UI changes.
- When adding or changing UI components, update existing stories or add new
  stories in `src/**/*.stories.tsx` in the same PR.
- Include key states and important interaction paths, not only the default happy
  path.
- Use the `cashfolio-app2: Storybook Tests` CI check for build and interaction
  verification when reviewing the current PR revision. Do not duplicate it
  locally just to review the PR, including while CI is pending or unavailable.
- During implementation, including changes to story play functions, run focused
  interaction tests when they provide inexpensive feedback. Leave full Storybook
  builds/tests to CI by default; use local runs for a concrete investigation, a
  relevant gap in CI coverage, or an explicit user request.

Chromatic publishing:

- Workflow: `.github/workflows/build.yml` (`cashfolio-app2: Publish Storybook`
  job)
- Trigger: trusted pull requests (same repository), pushes to `main`, and manual
  `workflow_dispatch`
- Behavior: publish-only (`exitZeroOnChanges` + `exitOnceUploaded` +
  `autoAcceptChanges`) so CI does not block on visual/component review results
  and does not require baseline acceptance
- Snapshot scope: Chromatic 19 enables TurboSnap by default. Keep
  `onlyChanged: false` in the action and `--no-only-changed` in the local CLI
  script so all stories stay eligible for snapshots. The Chromatic project
  currently has UI Tests and UI Review disabled. A successful upload confirms
  publication only. If visual tests are enabled, check the Chromatic build for
  results because the workflow returns after upload.
- Pull requests from forks skip Storybook publishing to avoid exposing
  `CHROMATIC_PROJECT_TOKEN`
- For trusted pull requests, GitHub Environment `preview-cashfolio-storybook`
  uses Chromatic `storybookUrl` so PRs have a native deployment link to the
  latest Storybook preview
- For pushes to `main` (and manual workflow runs), GitHub Environment
  `staging-cashfolio-storybook` is used with the same Chromatic deployment URL
- Required secret: `CHROMATIC_PROJECT_TOKEN`
