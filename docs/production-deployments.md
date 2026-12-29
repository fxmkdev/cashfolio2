# Production deployments

1. To publish a new release, run **Build** on `main` with **Force a release**
   enabled. Wait for the checks, staging deployment, and release publication to
   succeed. Confirm that the published GitHub release points to the build
   commit.
2. Run **Deploy** from the published `vX.Y.Z` tag and choose `prod`. Both
   services default to enabled. For an app-only release, deselect Redis.
3. Check the deployment logs for the expected image version and short commit
   SHA. Confirm that the app responds and shows the release version.

The production check runs during version generation, before the app deployment
or Redis build. It rejects branches (even `main` at a tagged commit), drafts,
prereleases, and tags without a published stable GitHub release. It also stops
if GitHub cannot verify the release or the tag no longer matches the build. The
[automatic Redis check](preview-environments.md#shared-staging-redis) targets
staging only. Production Redis still builds and deploys from the selected
release when Redis is enabled in **Deploy**. Its deployment lock is separate
from staging.

## Rollback

Before selecting an earlier app release, confirm that it works with the
[migrations already applied in production](../apps/cashfolio-app2/docs/deployment.md#balance-account-type-cutover)
and preserves
[session security](../apps/cashfolio-app2/docs/deployment.md#session-security-cutover).
If any
[Viewer links](../apps/cashfolio-app2/docs/deployment.md#account-book-sharing)
exist, the release must enforce account book roles even when invitations are
disabled. For example, `v0.29.0` checks membership alone and would let Viewers
edit book settings. Stop if you cannot verify compatibility.

Choose a compatible published stable release and confirm the image is still
available. GitHub runs the workflow from the selected revision. For older tags
or reruns that predate the production check, verify the release and commit
manually before deploying.
