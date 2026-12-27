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
if GitHub cannot verify the release or the tag no longer matches the build.
Staging and preview deployments keep their existing rules.

For a rollback, select an earlier published stable release and confirm the image
is still available. GitHub runs the workflow from the selected revision. Tags
and reruns from before this check was introduced may use older workflows, so
verify the release and commit manually in those cases.
