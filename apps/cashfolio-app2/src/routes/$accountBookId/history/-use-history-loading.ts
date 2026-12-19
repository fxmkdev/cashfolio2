import { useEffect, useState } from "react";
import {
  loadCompleteHistory,
  type HistoryLoadRequest,
  type HistoryLoadSnapshot,
} from "./-history-loading";
import { loadHistoryBatch } from "./-page-loader";

type LoadState = Partial<HistoryLoadSnapshot> & {
  key: string;
  error?: Error;
};

export function useHistoryLoading(
  request: HistoryLoadRequest,
  reloadKey: string,
) {
  const key = `${reloadKey}:${JSON.stringify(request)}`;
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<LoadState>({ key });

  useEffect(() => {
    const controller = new AbortController();
    setState({ key });
    void loadCompleteHistory(
      request,
      loadHistoryBatch,
      controller.signal,
      (snapshot) => {
        if (controller.signal.aborted) return;
        if (
          import.meta.env.MODE === "e2e" &&
          import.meta.env.VITE_HISTORY_BENCHMARK === "1"
        )
          performance.mark("history:snapshot", {
            detail: {
              count: snapshot.history.points.length,
              revision: snapshot.revision,
              complete: snapshot.complete,
              opening: snapshot.history.openingBalancePoint,
              latestNetWorth: snapshot.history.points.at(-1)?.netWorth,
            },
          });
        setState({ key, ...snapshot });
      },
    ).catch((cause: unknown) => {
      if (!controller.signal.aborted)
        setState((previous) => ({
          ...previous,
          key,
          error:
            cause instanceof Error
              ? cause
              : new Error("History could not be loaded. Please retry."),
        }));
    });
    return () => controller.abort();
  }, [request, reloadKey, key, retry]);

  const current: LoadState = state.key === key ? state : { key };
  return { ...current, retry: () => setRetry((value) => value + 1) };
}
