# Preview cleanup

Preview cleanup runs on `pull_request.closed`, daily at 02:17 UTC, and on manual
request. GitHub's public repository policy blocked `pull_request_target` before
any cleanup job could start. The close handler requires a PR number and a head
branch in this repository. Both jobs explicitly check out the default branch and
use read-only GitHub permissions with the existing Fly and Neon credentials.

The daily run recovers from missed events, including
[closes with merge conflicts](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request),
and temporary provider or tool-download failures. It discovers Fly apps and Neon
branches, follows Neon pagination, and extracts PR numbers only from strict
current/legacy preview names. Fly listing, ownership checks and deletion
confirmation are scoped to the configured `FLY_ORG` slug; apps with another or
unknown organization cannot be deleted. Neon candidates must be unprotected,
non-default children of `NEON_STAGING_BRANCH_ID` in the configured staging
project. Shared infrastructure is never a candidate.

Close events and explicit PR requests queue that PR even when no resources exist
yet. Each cleanup job shares `cashfolio-preview-pr-<number>` concurrency with
preview deployment and manual seeding. Under that lock, it refreshes the
resource inventory and confirms the owning PR is closed immediately before each
deletion. Deployment checks that the same-repository PR is still open before
provisioning. Open, unknown, fork-owned and ambiguous previews are preserved;
GitHub lookup failures prevent deletion. There are no preview age or count
limits.

Confirmed absence counts as success. Uncertain deletion responses are checked
before another write is attempted. Safe API reads have bounded retries;
remaining provider/permission errors fail the job instead of becoming an
unnoticed warning. Each provider must return a complete, valid inventory before
its resources are eligible. A failed provider inventory is reported separately;
the other provider's verified resources are still processed, and the run fails
after that work. Partial deletion failures also allow other eligible resources
to be processed.

Targeted discovery needs no provider inventory and skips flyctl installation.
During full discovery and locked cleanup, a flyctl installation failure disables
Fly operations but still allows verified Neon branches to be processed. The
helper receives the setup outcome and reports failure after that independent
work; a failed installation cannot silently fall back to another flyctl binary
on the runner.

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
