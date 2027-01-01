# AGENTS.md

Guidance for coding agents and contributors working in this repository.

This repository has multiple apps. This file includes:

- repository-wide collaboration rules
- app-specific conventions for `apps/cashfolio-app2`

Unless explicitly stated otherwise, app-specific paths and conventions in this
file and the linked docs are for `apps/cashfolio-app2`.

## Repository-wide Guidelines

- Use `pnpm` as package manager.
- Use Node 26 for local development, CI, and application runtime.
- Always author new handwritten application code, tests, scripts, and tooling
  (including custom ESLint rules) in TypeScript, and include them in the owning
  package's typecheck. Existing JavaScript files can be migrated separately;
  generated JavaScript and build output are not handwritten source.
- Keep changes focused and minimal; avoid unrelated refactors.
- Keep docs in sync when introducing new patterns or conventions.
- Before starting implementation work, run `git fetch origin` and base new
  branches or worktrees on the freshly fetched `origin/main`.
- When updating an existing feature branch with changes from `main`, always run
  `git fetch origin` followed by `git rebase origin/main`. Never merge `main` or
  `origin/main` into a feature branch. Resolve conflicts and continue the rebase
  rather than switching to a merge.
- Preserve individual commits during rebases by default. If replaying
  intermediate commits would cause avoidable or repeated conflict resolution,
  consider proposing a squash. Explain why it would help, identify the commits
  to combine, and describe the loss of individual commit history. Obtain
  explicit user confirmation of that proposal before squashing; permission to
  rebase, resolve conflicts, or force-push does not imply permission to squash.
- Without that confirmation, preserve the commits. After confirmation, combine
  only the approved commits, preserve their combined changes, and rebase onto
  freshly fetched `origin/main`. This approval requirement applies to rewriting
  feature-branch history; completed PRs retain the existing squash-merge policy.
- After rebasing a published feature branch, push the rewritten history to the
  same remote branch with `git push --force-with-lease origin <feature-branch>`
  so its open PR updates in place. If the lease fails, inspect the remote
  changes before retrying; never bypass it with `--force`.
- TanStack Start route filenames often contain `$` (for route params). In shell
  commands, always treat these paths as literals to avoid variable expansion.
  - Prefer wrapping such paths in single quotes, e.g.
    `cat 'apps/cashfolio-app2/src/routes/$accountBookId/$accountId/index.tsx'`.
  - Or escape the `$` as `\$` when quoting is awkward.
  - For git commands, use `--` before paths, e.g.
    `git add -- 'apps/cashfolio-app2/src/routes/$accountBookId/$accountId/index.tsx'`.
- Pull request titles must follow Conventional Commits because GitHub squash
  merge is configured to use the PR title as the commit on `main`.
  - Format: `<type>(optional-scope): <description>`
  - Example: `feat(cashfolio-app2): add archived-account unarchive action`
  - Use descriptive commits inside the PR for review clarity; the PR title is
    the canonical squash commit message.
- When the current Codex/chat thread already has an open pull request, push any
  newly applied changes to that PR branch unless explicitly instructed
  otherwise; fetch first and follow the rebase requirement above when
  `origin/main` has advanced beyond the branch base.
- After you address a pull request review comment, resolve that conversation in
  the PR.
- Keep `@types/node` aligned with the current runtime major (Node 26). Do not
  upgrade to Node 27+ typings until the runtime migration is planned.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full contribution guidelines.

## Docs Structure

- Shared workspace docs: `docs/`
- App-specific architecture docs:
  - `apps/cashfolio-app2/docs/`

## Development Commands

```bash
pnpm --filter cashfolio-app2 dev              # Start dev server
pnpm --filter cashfolio-app2 build            # Production build
pnpm --filter cashfolio-app2 typecheck        # tsc --noEmit
pnpm --filter cashfolio-app2 lint             # ESLint check
pnpm --filter cashfolio-app2 test:unit        # Run unit/integration tests
pnpm --filter cashfolio-app2 test:unit:coverage:ratchet # Run coverage + enforce no-regression baseline
pnpm --filter cashfolio-app2 coverage:ratchet:accept # Accept current coverage as new baseline (explicit follow-up step)
pnpm --filter cashfolio-app2 format           # Prettier check
pnpm --filter cashfolio-app2 prisma:generate  # Regenerate Prisma client (no DATABASE_URL required)
pnpm lint:workflows                           # actionlint check for GitHub workflows/actions
```

## cashfolio-app2 Working Conventions

- Follow
  [module ownership and import boundaries](apps/cashfolio-app2/docs/module-boundaries.md)
  for shared contracts, pure logic, shared UI, route privacy, server facades,
  server-only filenames, and test/story support. Run the app lint command to
  check import boundaries and eager runtime cycles.
- Follow the
  [UI capitalization guidelines](apps/cashfolio-app2/docs/ui/copy-and-formatting.md#capitalization):
  use Title Case for short UI labels and titles, sentence case for prose,
  instructions, and status messages. Review visible copy and accessible names
  together.
- Follow the
  [slash-spacing guidelines](apps/cashfolio-app2/docs/ui/copy-and-formatting.md#slashes):
  use no spaces between single-word terms (`Gain/Loss`), spaces on both sides
  when either alternative is multiword (`Income Category / Expense Category`),
  and spaced separators for displayed hierarchy paths (`Assets / Cash`). Exclude
  shared qualifiers when assessing the alternatives
  (`Debit Accounts/Categories`, `Income/Expense Category`).
- Use `User`/`user` for identities in app-owned code; reserve
  `Account`/`account` for the financial business entity. Use "Cashfolio account"
  for customer-facing identity references and "user" in admin actions, applying
  the general capitalization policy to labels. Explicit provider terms and
  documented legacy URLs are exceptions. See
  [Identity and financial-account terminology](apps/cashfolio-app2/docs/ui/copy-and-formatting.md#identity-and-financial-account-terminology).
- Use the shared AG Grid `DataGrid` for all tables, including small, read-only,
  and modal tables. See the
  [table guidelines](apps/cashfolio-app2/docs/ui/grids-and-hierarchies.md#tables).
- Use tree selectors for hierarchical choices, following the
  [hierarchical selection pattern](apps/cashfolio-app2/docs/ui/grids-and-hierarchies.md#hierarchical-selection).
- Prefer Mantine styling; use CSS modules when manual styling is required.
- Import Prisma enums from `src/.prisma-client/enums` (not `@prisma/client`).
- Do not edit `src/routeTree.gen.ts` (generated file).
- Use `@tabler/icons-react` for icons. Follow the shared
  [action icon reference](apps/cashfolio-app2/docs/ui/grids-and-hierarchies.md#action-icons),
  [contextual child creation](apps/cashfolio-app2/docs/ui/grids-and-hierarchies.md#contextual-child-creation),
  and
  [hierarchy organization pattern](apps/cashfolio-app2/docs/ui/grids-and-hierarchies.md#hierarchy-organize-mode)
  for hierarchy management, including row-action order and submission feedback.
- Use `@paralleldrive/cuid2` for unique IDs.
- Use Temporal through `src/shared/temporal.ts` for calendar operations on the
  server and browser. Keep `Date`/string adapters at Prisma, form, chart, and
  transport boundaries; distinguish UTC accounting days from local picker days.
- For server-side monetary math, use `decimal.js` to preserve precision (avoid
  native `number` arithmetic for money values).
- Report Income and Expenses as positive amounts for activity and zero for
  inactivity. Book Income as credits (negative) and Expenses as debits
  (positive). Model refunds through balance accounts, including in fixtures,
  tests and stories. See
  [Income, Expenses and refunds](apps/cashfolio-app2/docs/server/reporting.md#income-expenses-and-refunds).
- Use `react-number-format` for locale-aware number inputs.
- Use the active user locale for number formatting, with `en-US` as the fallback
  defined in `src/user-locale.ts`.
- Keep currency/crypto constants in `src/currencies.ts` and
  `src/cryptocurrencies.ts`.
- In `src/routes/`, non-route files must be prefixed with `-` or live inside a
  `-`-prefixed private folder so TanStack Router skips them during route-tree
  generation. Files inside an ignored folder do not need their own `-` prefix
  (for example, `src/routes/$accountBookId/$accountId/-ledger/page-view.tsx`).
  Group larger route-local implementations by concern and colocate their tests
  and stories with the implementation.

## Quality Checklist

- When reviewing an existing PR, use CI results for its current revision rather
  than repeating CI-covered checks locally. Pending or unavailable CI does not
  automatically justify local replacements. Run a local check during review only
  for a concrete investigation, a relevant gap in CI coverage, or an explicit
  user request; inspect failing CI logs and artifacts first.
- During implementation, including fixes made during a review, run relevant
  inexpensive local checks before pushing for fast feedback. Prefer focused unit
  tests, typecheck, and lint/format checks scoped to the change where practical,
  even when CI also runs them. Do not run unrelated checks or repeat successful
  local checks without new changes or a specific reason.
- Leave expensive verification such as full coverage runs, database-backed
  integration suites, production builds, E2E, and full Storybook builds/tests to
  CI by default. Run these locally only for a concrete investigation, a relevant
  gap in CI coverage, or an explicit user request; use the smallest useful run.
- Report CI evidence separately from local commands. Pending, missing, skipped,
  cancelled, or inaccessible checks are not passes; earlier green results do not
  validate later changes. Final merge readiness requires successful applicable
  CI checks for the final PR revision and no unverified local fixes.
- See [Verification Policy](CONTRIBUTING.md#verification-policy) for details.
- When intentionally raising coverage baseline, run
  `pnpm --filter cashfolio-app2 coverage:ratchet:accept` and commit
  `apps/cashfolio-app2/coverage-baseline.json` in the same PR.
- Install dependencies and regenerate Prisma clients when needed to perform the
  work, rather than solely to repeat CI verification.
- Update relevant docs in `docs/` (shared) or app-local `docs/` folders when
  behavior or conventions change.

## Architecture References

- [Architecture and ownership map](apps/cashfolio-app2/docs/architecture.md)
- [Module ownership and import boundaries](apps/cashfolio-app2/docs/module-boundaries.md)
- [Routing](apps/cashfolio-app2/docs/routing.md)
- [Server functions](apps/cashfolio-app2/docs/server-functions.md)
- [Account list valuation and reference balances](apps/cashfolio-app2/docs/valuation-reference-balances.md)
- [Database and Prisma](apps/cashfolio-app2/docs/database.md)
- [UI patterns](apps/cashfolio-app2/docs/ui-patterns.md)
