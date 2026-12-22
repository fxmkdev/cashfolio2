import type { HistoryIdentity } from "@/server/period-history";
import {
  loadCompleteHistory,
  type HistoryLoadRequest,
  type HistoryLoadSnapshot,
} from "./-history-loading";

type Entry = {
  book: string;
  snapshot: HistoryLoadSnapshot;
  freshness: HistoryIdentity & { validUntil: number };
};

type Validate = (
  accountBookId: string,
  signal: AbortSignal,
) => Promise<HistoryIdentity & { now: number }>;

// One active authenticated user per tab. Never expose a candidate to React
// until this visit has independently confirmed access and freshness.
export function createHistoryVisits(
  fetchBatch: Parameters<typeof loadCompleteHistory>[1],
  validate: Validate,
) {
  const entries = new Map<string, Entry>();

  function reconcile(book: string, current: HistoryIdentity) {
    for (const [key, entry] of entries) {
      const previous = entry.freshness;
      if (
        previous.userId !== current.userId ||
        previous.utcDay !== current.utcDay ||
        previous.publication !== current.publication ||
        (entry.book === book && previous.revision !== current.revision)
      )
        entries.delete(key);
    }
  }

  async function load(
    request: HistoryLoadRequest,
    signal: AbortSignal,
    publish: (snapshot: HistoryLoadSnapshot) => void,
  ) {
    signal.throwIfAborted();
    // The normalized request omits aggregate metric and inactive UI scopes.
    const key = JSON.stringify(request);
    const book = request.accountBookId;
    const entry = entries.get(key);
    if (entry) {
      try {
        const monotonicStart = performance.now();
        const wallStart = Date.now();
        const current = await validate(book, signal);
        signal.throwIfAborted();
        reconcile(book, current);
        // The monotonic clock can pause during sleep, and the wall clock can
        // move backwards. Only use their deltas to age the server timestamp.
        const elapsed = Math.max(
          performance.now() - monotonicStart,
          Date.now() - wallStart,
        );
        if (
          entries.get(key) === entry &&
          current.now + elapsed < entry.freshness.validUntil
        ) {
          entries.delete(key);
          entries.set(key, entry);
          publish(entry.snapshot);
          return;
        }
        entries.delete(key);
      } catch (error) {
        if (!signal.aborted) entries.clear();
        throw error;
      }
    }
    await loadCompleteHistory(request, fetchBatch, signal, (snapshot) => {
      signal.throwIfAborted();
      const { freshness, history } = snapshot;
      if (snapshot.complete && freshness) {
        reconcile(book, freshness);
        const metric = request.scopedMetric;
        // A vanished scope can cause the loader to retry using a different
        // selection. Never save that response under the original request.
        const sameScope = !metric || history.scopeSelection[metric] !== "total";
        if (sameScope && freshness.validUntil > 0) {
          entries.set(key, { book, snapshot, freshness });
          if (entries.size > 8) entries.delete(entries.keys().next().value!);
        }
      }
      publish(snapshot);
    });
  }

  return {
    load,
    forget: (request: HistoryLoadRequest) =>
      entries.delete(JSON.stringify(request)),
    clear: () => entries.clear(),
  };
}
