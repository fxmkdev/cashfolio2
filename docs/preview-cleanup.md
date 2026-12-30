# Preview cleanup

Preview cleanup runs on `pull_request_target.closed`, hourly at minute 17 UTC,
and on manual request. The close trigger also works for PRs with merge
conflicts. It requires a PR number and a head branch in this repository. Both
jobs check out only the default branch, use read-only GitHub permissions and
never execute PR code with the Fly and Neon credentials.

The hourly run recovers from missed events and temporary provider or
tool-download failures. It discovers Fly apps and Neon branches, follows Neon
pagination, and extracts PR numbers only from strict current/legacy preview
names. Fly listing, ownership checks and deletion confirmation are scoped to the
configured `FLY_ORG` slug; apps with another or unknown organization cannot be
deleted. Neon candidates must be unprotected, non-default children of
`NEON_STAGING_BRANCH_ID` in the configured staging project. Shared
infrastructure is never a candidate.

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

## Event policy and diagnostics

GitHub
[blocks `pull_request_target` by default in public repositories](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target#default-policy-for-pull_request_target).
Under **Settings → Actions → Policies**, keep the
[preview cleanup policy](https://github.com/fxmkdev/cashfolio2/settings/actions/rules/44415)
active and scoped to `.github/workflows/cleanup-preview.yml`. Allow
`pull_request_target`, `schedule` and `workflow_dispatch`. The policy also
permits `pull_request` for compatibility with the earlier close handler. Update
the policy and monitor together if the workflow path changes.

**Monitor preview cleanup** runs independently at minute 43 each hour and on
manual request. It checks for `pull_request_target` startup failures since the
previous successful scheduled scan or delivered alert was queued. The first scan
starts at monitor creation. Manual checks, cancellations and failed scans leave
the scheduled window unchanged. A failure in the **Report blocked PR-close
cleanup** step counts as a delivered alert. Keep that step name in sync with
`scripts/preview-diagnostics.mts`. If any close failed to start, the monitor
fails with a link to the latest blocked run, even if a subsequent close
succeeded. Inspect the run annotations, check the policy, and reconcile missed
previews manually. Verify recovery by closing a same-repository preview PR and
checking both deletion outcomes.

If Neon provisioning fails, the deploy job reports the project branch count, the
number of preview branches under staging and whether the requested name exists.
Compare these counts with the project's limit. HTTP 422 alone does not establish
that the limit was reached. Diagnostics only read inventory and never retry
creation or log provider response bodies.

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
Hourly recovery also removes leftovers from those older workflows.
