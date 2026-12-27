# Cashfolio Monorepo

This repository contains multiple Cashfolio applications and shared tooling.

## Runtime

Use Node 26 and pnpm 12 for local development. The repository includes
`.node-version` and `.nvmrc` files for version managers, and the root package
manifest pins the exact pnpm version.

## Documentation

- Contribution guidelines: [CONTRIBUTING.md](CONTRIBUTING.md)
- Shared workspace docs: `docs/`
  - [Cashfolio domain diagram](docs/cashfolio.excalidraw)
  - [Preview environments](docs/preview-environments.md)
  - [Production deployments](docs/production-deployments.md)
- App/package docs live alongside code:
  - [Shared book-cache contracts](libs/book-cache-contracts/README.md)
  - `apps/cashfolio-app2/docs/`
    - [Overview](apps/cashfolio-app2/docs/README.md)
    - [Routing and server functions](apps/cashfolio-app2/docs/routing.md)
    - [Database and Prisma](apps/cashfolio-app2/docs/database.md)
    - [UI patterns](apps/cashfolio-app2/docs/ui-patterns.md)

## Documentation-only pull requests

The Build workflow takes a fast path when every changed file is a regular,
non-executable Markdown file in this list:

- `AGENTS.md`, `CONTRIBUTING.md`, or `README.md` at the repository root
- `*.md` anywhere under `docs/` or `apps/cashfolio-app2/docs/`

CI checks the whole PR from its merge base and the resulting merge against the
base branch. Both paths of a rename must qualify, even if the base branch moved
a file while the PR was open.

Images, Storybook `.mdx` files, symlinks, other paths, and mixed changes run
full CI. An empty diff or a detection error also runs full CI.

Eligible PRs still generate a version and run Prettier on added and modified
Markdown. GitHub reports the other required jobs as skipped. CI skips builds,
application checks, publishing, and preview deployment. Pushes to `main`,
releases, and manual runs keep their usual behavior.

## Common Commands

```bash
pnpm --filter cashfolio-app2 dev
pnpm --filter cashfolio-app2 build
pnpm --filter cashfolio-app2 typecheck
pnpm --filter cashfolio-app2 format
```

## Restore a Local Database

Run `pnpm cashfolio restore-local` from the repository root with
`RESTORE_DB_URL`, `RESTORE_DB_NAME`, and `RESTORE_REDIS_URL` configured in the
environment or `tools/cli/.env`. The command restores `tools/cli/backup.dump`
and then clears book-scoped caches from the Redis instance selected by
`RESTORE_REDIS_URL`. Use a dedicated local restore Redis instance: cleanup
covers all books and environment namespaces on that instance. It removes legacy
`account-book:*` keys and all versions of period base entries/indexes,
generation pointers, History metrics, and account gain/loss caches (including
basis data); global `valuation:*` caches and unrelated keys are retained.

The app and CLI share cache namespaces and cleanup contracts through
`@cashfolio/book-cache-contracts`. Consumer scripts build its JavaScript and
declarations before use; see the
[package documentation](libs/book-cache-contracts/README.md) for ownership and
focused checks.

The Redis URL is required before database restoration begins. Cleanup uses
incremental scans and bounded deletion batches, reports the number of keys
actually deleted, and closes its connection on success or failure. A Redis
failure makes the command fail even though the database may already have been
restored. Automatic reconnection is disabled, with a 5-second socket connection
timeout, so connection or authentication failures terminate the command instead
of retrying indefinitely. Resolve the Redis issue before explicitly retrying.
