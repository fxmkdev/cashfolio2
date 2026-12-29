# Preview cleanup

Preview cleanup runs when a repository PR closes, daily at 02:17 UTC, and on
manual request. Close events use `pull_request_target` so merge conflicts do not
suppress cleanup. The cleanup workflow always checks out the default branch,
never PR code, and uses read-only GitHub permissions with the existing Fly and
Neon credentials.

The daily run recovers from missed events and temporary provider or
tool-download failures. It discovers Fly apps and Neon branches, follows Neon
pagination, and extracts PR numbers only from strict current/legacy preview
names. Neon candidates must be unprotected, non-default children of
`NEON_STAGING_BRANCH_ID` in the configured staging project. Shared
infrastructure is never a candidate.

Each cleanup job shares `cashfolio-preview-pr-<number>` concurrency with preview
deployment. Under that lock, it refreshes the resource inventory and confirms
the owning PR is closed immediately before each deletion. Deployment checks that
the same-repository PR is still open before provisioning. Open, unknown,
fork-owned and ambiguous previews are preserved; GitHub lookup failures prevent
deletion. There are no preview age or count limits.

Confirmed absence counts as success. Uncertain deletion responses are checked
before another write is attempted. Safe API reads have bounded retries;
remaining provider/permission errors fail the job instead of becoming an
unnoticed warning. Partial failures do not prevent other eligible resources from
being processed.

## Manual reconciliation

Use **Cleanup dynamic preview** in GitHub Actions. Leave `pr_number` empty to
scan all previews, or select one closed PR. The default `apply=false` reports
candidate deletions without changing resources. Set `apply=true` to delete the
verified closed-PR resources. Scheduled and close-event runs apply cleanup
automatically.

The helper is written in TypeScript under `scripts/`, included in the root
typecheck, and tested by `pnpm test:workflows`. Provider response bodies and
credentials are not logged. Cleanup changes activate after merging to the
default branch; manual runs also use that trusted revision. Older feature
branches may still carry earlier deployment workflows, so keep them rebased.
Daily recovery also removes leftovers from those older workflows.
