# Preview environments

Each push to a pull request branch starts a new Build run. It cancels the
previous run for that PR, even if the `cashfolio-app2` preview deployment is
already in progress.

## Dynamic preview behavior

[Documentation-only pull requests](../README.md#documentation-only-pull-requests)
skip preview deployment and the URL comment. If an earlier run created a
preview, it stays at that revision until another deployment or PR cleanup.

On other pull requests from this repository, CI:

1. Builds and pushes the `cashfolio-app2` image
2. Creates or reuses a Neon branch named
   `pr-<PR_NUMBER>-<BRANCH_TAIL_SLUG>-cashfolio-app2` from staging using
   `neondatabase/create-branch-action` (new branches inherit staging's current
   data)
3. Runs the shared Neon branch post-provision hook when the Neon branch was
   newly created
4. Creates or reuses a Fly app named
   `cashfolio-app2-pr-<PR_NUMBER>-<FLY_BRANCH_TAIL_SLUG>`
5. Sets Fly secrets (`DATABASE_URL`, `LOGTO_APP_SECRET`,
   `LOGTO_MANAGEMENT_API_APP_SECRET`, `SESSION_SECRET`), with `SESSION_SECRET`
   generated per deploy in CI
6. Deploys the PR image to
   `https://cashfolio-app2-pr-<PR_NUMBER>-<FLY_BRANCH_TAIL_SLUG>.fly.dev/`
7. Runs the Fly release command from the deployed image to apply Prisma
   migrations before the app Machines update
8. Posts/updates a PR comment with the dynamic preview URL

Preview deployment is gated by the app image build. Preview resource preparation
runs inside the same environment-scoped deployment job that deploys the app.
Unit tests, typecheck, lint, and format checks still run in CI, but they do not
block dynamic preview deployment.

The app image runs TanStack Start through Nitro's generated Node runtime. See
`apps/cashfolio-app2/docs/deployment.md` for the Nitro version-pin rationale and
the slim runtime migration payload.

To verify the deployed version, sign in to the preview, open an account book and
hover over the Cashfolio title. The version number in the tooltip should match
the `version` field from the same PR build's **Get version** step exactly,
including any prerelease suffix. The image tag and OCI label also include a
leading `v` and the commit SHA.

`<BRANCH_TAIL_SLUG>` is derived from the last segment of the PR branch name
(`head.ref`): lowercased, non-`[a-z0-9-]` characters replaced with `-`,
consecutive dashes collapsed, and leading/trailing dashes trimmed (fallback:
`branch`). If the slug is too long for Fly's 63-character app-label limit, CI
truncates it and appends `-<6-char-sha1>` for stable uniqueness.

`<FLY_BRANCH_TAIL_SLUG>` starts from `<BRANCH_TAIL_SLUG>`, then replaces Fly
reserved app-name terms before applying the same truncation rule. For example,
`github` becomes `gh` so branch names such as `fix-github-actions` do not
produce Fly app names that are rejected for phishing prevention.

Staging and preview releases run migrations only. Seeding is manual-only: open
**Seed Database** in GitHub Actions, choose **Run workflow**, and select `main`
for staging or the open PR's branch for its existing preview. The job uses that
app's deployed seed code and replaces its application data without recreating
the Neon branch. Existing previews retain their data across subsequent
deployments; new previews continue to inherit staging's current data. See
[Synthetic staging and preview data](staging-database-refresh.md) for
configuration, replacement behavior, and first-deployment requirements.

Redis cache note:

- Dynamic preview apps use the shared staging Redis cache. CI injects
  `STAGING_REDIS_URL` into each preview app as `REDIS_URL` (no per-PR Redis
  instance is provisioned).

When a PR is closed, CI deletes the corresponding Fly app and Neon branch.
Hourly reconciliation recovers missed cleanup; see
[Preview cleanup](preview-cleanup.md) for ownership checks, concurrency and
manual dry runs.

Dynamic preview CI uses a single GitHub environment:

- `preview-cashfolio-app` for all app preview deployments (with dynamic
  `environment_url` per PR)

Fly machine lifecycle note:

- The shared app Fly template sets `auto_stop_machines = "suspend"` for all
  environments (preview, staging, and prod), so this applies to preview apps
  too.
- Operational impact is mainly preview/staging because production typically
  keeps machines running, and `FLY_MIN_MACHINES_RUNNING` is still honored.

### Shared staging Redis

Staging and all dynamic previews share one Redis machine. A Redis deployment
briefly interrupts cache access for all of them. PRs that change the Redis
image, deployment scripts or Docker build context rules start a disposable
container with test credentials and run the same probe as staging. PR builds
never deploy Redis. After CI and the staging app deployment succeed on `main`,
[Build](../.github/workflows/build.yml) checks the Redis image on Fly. It
compares the `cashfolio.redis.inputs` image label with a fingerprint of the
Dockerfile, entrypoint, Redis configuration and both Fly templates in
[`infra/cashfolio-redis`](../infra/cashfolio-redis). A verified match skips the
build, snapshot and restart, even if the machine is suspended.

The first run replaces the unlabeled image once. A later successful build
catches up after failed CI, even if only app files changed in the meantime.
Automatic runs compare the Redis inputs with current `main` before joining the
deployment queue. This keeps a late, superseded build from displacing a pending
update. They repeat the check after acquiring the lock and before deploying.

Manual and automatic staging Redis runs share the same deployment lock and
`staging-cashfolio-redis` environment. The Fly token needs access to inspect
machines, create and list volume snapshots, start a suspended machine, run
commands and set machine metadata in addition to building and deploying.

1. Before replacement, the [deployment script](../scripts/deploy-redis.mts)
   checks that both the proposed Fly configuration and the single staging
   machine mount the `data` volume at `/data`. It waits up to five minutes for a
   fresh snapshot and logs its ID. If that fails, inspect Fly snapshots and
   retry after any pending snapshot finishes.
2. The script checks the same volume and image inputs after deployment. It
   checks the pinned runtime version, completed loading and healthy append-only
   persistence in `/data`. The app user runs an authenticated `EXISTS` read. Its
   ACL denies `PING`. Credentials stay on the machine.
3. After the local probe succeeds, the script polls Fly for a passing TCP
   service check on port 6379 on the same machine version. If the check stays
   critical or the machine changes, verification fails. Check the Fly service
   and Redis bind address before retrying.
4. The script records the verified image digest in `cashfolio_redis_verified`
   machine metadata. If verification fails, inspect the machine and logs. Rerun
   the failed Build job to retry verification of an applied image without
   another replacement. The workflow never restores data automatically.

For a forced staging deployment, run [Deploy](../.github/workflows/deploy.yml)
from `main` or a tag with only Redis selected. A manual rollback lasts until the
next successful build of `main`. Revert the Redis change on `main` for a lasting
rollback. Older tags run their original workflows, so check the snapshot and
avoid overlapping deployments manually. App-only dispatches skip Redis.
[Production deployments](production-deployments.md) remain manual.

### Neon branch lifecycle

1. CI sets `expires_at` to 14 days in the create-branch step.
2. Newly created branches run
   `apps/cashfolio-app2/scripts/neon-branch-post-provision.sh` before Fly app
   secrets are staged.
3. Existing branches skip the post-provision hook because they are reused, not
   reset from production.
4. The expiration is a safety fallback in case close-time cleanup fails.
5. For long-lived PRs without updates, the Neon preview branch can expire before
   the PR is closed.
6. A later PR update (`synchronize`) will recreate/reuse the branch name and
   restore preview DB provisioning.

## Required GitHub configuration

Dynamic preview deployment reads configuration from the `preview-cashfolio-app`
environment. Keep preview-only app configuration there so the reusable deploy
job can prepare resources and deploy the app as a single GitHub environment
deployment.

### Secrets

- `FLY_API_TOKEN`
- `LOGTO_APP_SECRET`
- `LOGTO_MANAGEMENT_API_APP_SECRET`
- `NEON_API_KEY`
- `SEED_USER_EXTERNAL_IDS` (manual seeding only; existing repository secret)
- `CURRENCYLAYER_API_KEY`
- `COINLAYER_API_KEY`
- `MARKETSTACK_API_KEY`
- `STAGING_REDIS_URL`

### Variables

- `FLY_PRIMARY_REGION`
- `FLY_MIN_MACHINES_RUNNING`
- `FLY_MEMORY`
- `FLY_CPU_KIND`
- `FLY_CPUS`
- `LOGTO_ENDPOINT`
- `LOGTO_APP_ID`
- `LOGTO_MANAGEMENT_API_ENDPOINT`
- `LOGTO_MANAGEMENT_API_RESOURCE`
- `LOGTO_MANAGEMENT_API_APP_ID`
- `NEON_STAGING_PROJECT_ID`
- `NEON_STAGING_BRANCH_ID`
- `NEON_DATABASE_NAME` (optional; defaults to `neondb`)
- `NEON_ROLE_NAME` (optional; defaults to `neondb_owner`)
- `FLY_ORG` (required organization slug for preview creation and cleanup)
