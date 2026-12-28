# Request and workload limits

Cashfolio bounds individual inputs and valuation work within each incoming
request. These safeguards suit the current restricted-access application and
supplement authorization and same-origin checks; they are not an edge-level or
volumetric DDoS defense.

## Input boundaries

The custom server entry point reads at most 5 MiB before handing a request to
TanStack Start for deserialization. It measures actual bytes, including requests
without a trustworthy `Content-Length`, cancels overflow with `413`, and limits
body reading to ten seconds (`408` on timeout/disconnect). The statement
importer checks file size before reading a CSV. Browser validation is advisory;
server contracts independently enforce the limits.

Browser-safe defaults live in `src/shared/resources/resource-limits.ts`:

| Input                            | Maximum                     |
| -------------------------------- | --------------------------- |
| Transactions in one import       | 1,000                       |
| Total bookings in one import     | 5,000                       |
| Bookings in one transaction      | 100                         |
| Submitted IDs or reorder entries | 1,000, before deduplication |
| Description                      | 4,000 characters            |
| Name                             | 255 characters              |
| Identifier                       | 128 characters              |
| Currency/instrument code         | 64 characters               |

In Gain/Loss and Flow of Funds links, a virtual transfer-clearing account ID can
exceed 128 characters. The 64-character limit applies to each embedded unit code
separately.

An import remains one account-book transaction. The server rejects oversized
imports before business writes. Users must split them explicitly. Limits apply
to submitted writes without truncating input or rewriting stored data.

Both simple and split transaction editors validate description lengths before
submission and retain the draft when validation fails.

## Database retries and resubmission

Within one request the
[book mutation runner](../src/server/run-account-book-mutation.server.ts) can
start a fresh transaction after a confirmed rollback for a write conflict or
deadlock. The [retry policy](../src/server/database-conflict-retry.server.ts)
allows three attempts in total for Prisma `P2034` or `P2010` with PostgreSQL
`40P01`. Each attempt reacquires the book lock and repeats state-dependent
validation. A busy lock, validation error, uncertain commit or post-commit
cleanup failure does not trigger another attempt.

The client never automatically resubmits the mutation. After a lost response,
check saved data before deciding whether to submit again. For a confirmed
import, retry only the ledger read. See the
[conflict tests](../src/server/database-conflict-retry.server.test.ts) and
[import recovery tests](../src/routes/$accountBookId/$accountId/-statement-import/use-import-submission.test.ts).

## Request-local calculation budgets

Each incoming request can use at most 250 distinct provider HTTP attempts,
including retries and backtracking. A shared attempt counts once toward every
request using it, even if that request joins after the attempt began. Stable
attempt identities prevent double-counting when nested jobs reach a request
through multiple paths. Physical provider usage is recorded only once. Redis
hits need no provider attempts. Successful probes are memoized within their
owning request or job, including without Redis; rejected probes are evicted.

In-flight provider lookups, period base-data loads, History metrics, and account
gain/loss summary and basis loads are shared within one server process by
verified application user ID and the complete existing lookup key. `ensureUser`
binds the identity only after validating an active application user. Every
caller still authorizes its own book access before joining. User IDs never come
from request inputs, and completed Redis entries retain their existing keys.

Each shared job owns its resource context, mutable valuation maps, abort signal,
fixed 60-second deadline, and 250-attempt ledger. A joining request inherits the
job's past attempts for accounting, not its initiating caller's resource
context. Joining never extends the job deadline. A caller's cancellation,
deadline, or exhausted budget detaches only that caller; the job continues for
remaining subscribers. Losing the last subscriber aborts the job and removes its
registry entry. Job failures, including the job's own limits, are returned to
all remaining subscribers. Settled jobs and empty user registries are removed,
and failures can be retried by a new load.

Unbound HTTP requests retain request-local deduplication. Context-free
background callers share a separate in-flight map and cannot join authenticated
HTTP jobs. There is no distributed coordination or aggregate per-user quota.

Expensive reads start a 60-second cooperative deadline after authorization.
Internal helpers share their owning context's deadline rather than extending it.
Shared jobs use their own deadline while each caller retains its request
deadline. Calculation units and provider attempts check the budget; provider
fetches and retry delays receive the owning context's abort signal. Existing
per-provider ten-second timeouts, bounded Marketstack retries, backtracking,
caching, and deduplication remain in place. Redis connect/command timeouts
remain one second with cache fallback.

A provider-attempt limit returns `429`; an expired read deadline returns `503`.
Responses carry `X-Cashfolio-Resource-Limit` and `Retry-After`, so clients do
not classify errors by message wording. Budget errors propagate through
valuation fallbacks rather than becoming successful partial calculations or
cached missing-price results. Logs include the error category and status,
without financial payloads or secrets.

Resource contexts contain cancellation, a deadline, a bounded attempt ledger and
memo, closed-state checks, and optional verified user identity. Shared jobs also
forward attempt identities to their subscribers. Completion, failure, or
disconnect closes and aborts the owning context idempotently, preserving the
original failure and preventing later provider attempts by delayed siblings.
Response-stream completion/failure also closes the context. Calculation workers
stop dequeuing after a failure and wait for already-started workers before
propagating it.

There are no per-user rates, concurrency leases, shared provider quotas,
database admission calls, or Prisma query interception. Ordinary database and
accounting operations do not depend on an admission store.

## History loading

On an in-app return, History validates completed data against the authenticated
book revision, user, UTC day, publication cutoff and server time before reuse.
Validation errors discard the candidate and follow normal error handling. A
changed or expired dataset requires a fresh load. **Retry History** always
bypasses browser reuse. See [Period Caching](server/caching.md).

History loads the dataset through sequential client-side batches, starting with
12 months or 5 years. It publishes the recent chart after accumulating 24
monthly or 10 yearly points, or reaching the book's beginning for shorter books.
This window covers the default visible range and rolling-average lookback. If
adaptive shrinking would overshoot that window, only the request that fills it
is clipped. Backfill resumes at the last size that fit the budget. Older batches
continue loading in the background with a consistent revision. The internal API
retains its exclusive `before` cursor and integer `pageSize` maximums of 120
months or 100 years. Opening balances are calculated only in the earliest batch;
earlier responses have `openingBalancePoint: null`. No business-date cutoff or
public pagination setting is introduced.

A request-level provider-attempt or read-deadline failure halves the batch size,
rounded down to at least one, and retries the same cursor in a fresh request.
The smaller size applies to the rest of that load. Failed batches contribute
nothing. If one period still exceeds a budget, loading stops with an error.
Network, unknown, and revision errors also stop immediately. There is no quota
waiting, backoff, checkpoint persistence, or automatic revision restart.

**Retry History** starts the entire load again with the default batch size.
Failed batches are discarded; an already published recent chart remains visible
if backfill fails. Scope options are merged chronologically. Saved inactive
scopes remain unchanged until the complete option set is available, and an
undiscovered active scope delays publication until it is found or the full
history determines a fallback. Changing book/mode/concrete scope/locale,
invalidating the router, or leaving History cancels the old load, and obsolete
results cannot update the chart. Aggregate metric changes reuse the active load.

The global progress bar stays active throughout the History load, including
adaptive retries, scope normalization, and background loading. Once the recent
chart is ready, selection controls become usable and “Loading earlier history…”
explains why the bar is still active. Range buttons remain disabled and the
navigator hidden until history is complete, including after background errors.
Chart state preserves the visible dates and legend choices while older points
are prepended. An existing chart remains visible with its previous scope and
disabled selection controls during foreground refreshes. Errors stop the bar and
re-enable the mode and View selectors while retaining the previous chart and its
labels. **Retry History** retries the failed selection from the beginning. When
that selection differs from the last successful one, **Restore Previous View**
restores its mode, metric, and scopes through normal navigation and a fresh
load. It does not reuse partial batches or bypass revision checks.
Same-selection failures do not show a redundant restore action. Rolling
averages, cumulative calculations, opening balances, and drill-downs retain
their existing financial semantics.

## Deployment and tuning

This PR adds no database migration, new service, or secret. Main's
account-tracking schema migration still runs through the normal deployment
process. The earlier unmerged workload migration and schema additions have been
removed. Preview-only workload tables created by an earlier revision may remain
unused; deployment does not delete them or business data.

Defaults live in `src/shared/resources/resource-limits.ts`, with History batch
defaults in `src/shared/reporting/history-window-policy.ts`. Adjust them through
reviewed changes with boundary tests. Observe request errors and existing
provider-usage reporting before raising budgets, and check provider subscription
capacity.

The deadline is cooperative: it cannot forcibly cancel an already-running
database query or preempt synchronous CPU work. Budgets apply per incoming
request, not across users or instances, and do not cap aggregate provider
subscription spending. Revisit shared admission if access becomes public or
observed usage makes it necessary.

## Securities reference data

Authenticated Securities RPCs accept a name/symbol query (255 characters), an
optional exact provider exchange identifier (64 characters), fixed 20-row pages
and bounded offsets aligned to page boundaries. No column filters, sort fields,
facets or catalogue scans are accepted. Each listing cache miss fetches only the
requested provider page. Search pages, including empty results, last 24 hours;
the separately paginated exchange directory lasts seven days and is bounded to
10,000 entries. Exchanges load when the control opens or a saved/URL MIC needs
its label. Bare navigation and draft edits fetch no listings, metadata or
prices. Submitted URLs request only their browsed page. Selection restoration
uses that page's fresh signed row when available; otherwise it requests at most
one 20-row search page for the exact symbol and optional MIC, requiring an exact
match without additional scans. The normal search cache and budget apply. User
exchange preferences are stored on User with authenticated reads and same-origin
updates; those operations make no provider calls.

Signed selected-listing references expire after 24 hours and are validated
before requesting history or ISIN metadata. No catalogue query or separate
provider identity lookup is needed. History uses the normal 60-second read
deadline, provider-attempt ledger, shared user-scoped work and bounded
Marketstack timeouts/retries. Its separate versioned Redis cache preserves
usable complete/partial history for 24 hours; no-data, all-unusable and
deterministic data failures have a five-minute cooldown. Retry cannot bypass the
cooldown; expiry does not automatically fetch. Transient/configuration/quota
errors remain uncached. At most 5,000 raw history observations are loaded,
including omitted prices; pagination uses raw counts. Diagnostics emit counts
and at most five safe date/reason/type/numeric samples per affected page. Cache
hits consume no provider attempts. Redis failure preserves bounded provider
fallback.

ISIN metadata uses an independent authenticated RPC and read budget, so failure
cannot block details or history. Only selection triggers the ticker lookup; bare
navigation, drafts, paging, range changes and history retries do not. A
URL-restored selection triggers the same selected-only metadata/history work.
Signed symbol/MIC identity must match the ticker response exactly. Validated
metadata, including missing ISINs, lasts seven days in a separate Redis
namespace; failed or mismatched responses are not cached as missing ISINs.
Missing selected MICs skip retrieval. The existing timeouts, bounded retries,
shared user-scoped work and per-attempt reporting apply, using
`SECURITY_METADATA`. See
[Securities metadata](securities.md#selected-listing-isin-metadata) for
validation and cancellation behavior.

No bulk refresh, scheduled refresh, deployment initialization or Marketstack
smoke/preflight runs remain. Overage is USD 0.003996 per HTTP request; retries,
selected metadata requests and exchange-directory pages also count. The stated
maximum additional-cost limit is USD 20; this change adds no aggregate runtime
spending guard. Existing per-request budgets do not enforce an account-wide
monetary cap. Use the provider/account limit for aggregate spending.
Implementation and verification must use fixtures/mocks with zero live
Marketstack calls. See [Securities operations and caching](securities.md) for
details.
