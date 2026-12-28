import {
  resourceFailure,
  type ResourceFailure,
} from "@/shared/resources/resource-error";
import { useEffect, useState } from "react";
import {
  type HistoryLoadRequest,
  type HistoryLoadSnapshot,
} from "./-history-loading";
import { loadHistoryBatch, validateVisit } from "./-page-loader";
import { createHistoryVisits } from "./-history-visits";

const visits = createHistoryVisits(loadHistoryBatch, validateVisit);
if (typeof window !== "undefined")
  window.addEventListener("pagehide", visits.clear);

type LoadState = Partial<HistoryLoadSnapshot> & {
  key: string;
  error?: { resource?: ResourceFailure };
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
    if (
      import.meta.env.MODE === "e2e" &&
      import.meta.env.VITE_HISTORY_BENCHMARK === "1"
    ) {
      for (const mark of [
        "route",
        "request",
        "response",
        "snapshot",
        "chart",
        "complete",
      ])
        performance.clearMarks("history:" + mark);
      performance.mark("history:route");
    }
    void visits
      .load(request, controller.signal, (snapshot) => {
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
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted)
          setState((previous) => ({
            ...previous,
            key,
            error: { resource: resourceFailure(cause) },
          }));
      });
    return () => controller.abort();
  }, [request, reloadKey, key, retry]);

  const current: LoadState = state.key === key ? state : { key };
  return {
    ...current,
    forget: visits.forget,
    retry: () => {
      visits.forget(request);
      setRetry((value) => value + 1);
    },
  };
}
