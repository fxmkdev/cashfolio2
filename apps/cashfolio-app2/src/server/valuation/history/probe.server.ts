import { Temporal } from "../../../shared/temporal";
import {
  checkResourceBudget,
  createUserScopedSharedWork,
} from "../../resource-context.server";
import { RESOURCE_LIMITS } from "../../../shared/resources/resource-limits";
import { historyCapability } from "./capability.server";
import {
  MAX_HISTORY_PAGES,
  fetchHistory,
  type HistoryBatch,
} from "./provider.server";
import {
  HistoryFeatureUnavailable,
  HistoryPending,
  type HistorySeries,
} from "./types";
import { NO_DATA_FETCH_RESULT, type FetchRateResult } from "../types";
import { toDayString } from "../date-utils";

type Probe = {
  series: HistorySeries;
  date: Date;
  single: () => Promise<FetchRateResult>;
};
type Points = Record<string, number | null | "empty">;
export type QuoteState = Record<string, Points>;
const ranges = createUserScopedSharedWork<HistoryBatch>();

function windowFor(date: string, publication: string) {
  // Providers accept at most 365 inclusive dates. Align windows across
  // readers, including the extra day of a leap year.
  const day = Temporal.PlainDate.from(date);
  const start = day.with({ month: 1, day: 1 });
  const from = day.dayOfYear > 365 ? day : start;
  const end = start.add({ days: 364 });
  const to = day.dayOfYear > 365 ? day : end;
  return {
    from: from.toString(),
    to: to.toString() > publication ? publication : to.toString(),
  };
}

type Window = ReturnType<typeof windowFor>;

function storeRange(
  series: HistorySeries,
  window: Window,
  batch: HistoryBatch,
  points: Points,
) {
  for (const point of batch.points[series.key]!)
    points[point.date] = point.value;
  // Only validated stock gaps can skip individual probes. Unusable quotes
  // and explicit FX/crypto timeframe no-data still require a day response.
  if (series.provider === "MARKETSTACK") {
    const unavailable = new Set(batch.unavailable?.[series.key]);
    for (
      let day = Temporal.PlainDate.from(window.from);
      day.toString() <= window.to;
      day = day.add({ days: 1 })
    ) {
      const key = day.toString();
      if (!(key in points) && !unavailable.has(key)) points[key] = "empty";
    }
  }
  points[`range:${window.from}`] = null;
}

function rangeLoader(publication: string, reserve: (cost: number) => void) {
  const capabilities = new Map<
    string,
    Awaited<ReturnType<typeof historyCapability>>
  >();
  return async (series: HistorySeries, window: Window, points: Points) => {
    if (window.from === window.to || `range:${window.from}` in points)
      return false;
    const provider = series.provider;
    const capability =
      capabilities.get(provider) ?? (await historyCapability(provider));
    capabilities.set(provider, capability);
    if (capability.supported === false || !capability.configured) return false;

    // Reserve every possible page before starting a Marketstack batch.
    reserve(provider === "MARKETSTACK" ? MAX_HISTORY_PAGES : 1);
    const key = JSON.stringify([series.key, window, publication]);
    try {
      const batch = await ranges(key, () =>
        fetchHistory(
          { series: [series], ...window, mode: "range" },
          { probeMissingSymbols: true },
        ),
      );
      if (!batch.complete)
        throw new Error("Incomplete historical price range.");
      if (capability.supported !== true) await capability.set(true);
      capability.supported = true;
      storeRange(series, window, batch, points);
    } catch (error) {
      if (!(error instanceof HistoryFeatureUnavailable)) throw error;
      await capability.set(false);
      capability.supported = false;
    }
    return true;
  };
}

export function createPriceWork(
  publication: string,
  quotes: QuoteState,
  attempts: () => number,
  deadline: number = Date.now() + RESOURCE_LIMITS.readMs,
) {
  let tail = Promise.resolve();
  let failure: unknown;
  let progressed = false;

  function reserve(cost: number) {
    checkResourceBudget();
    // Leave room for provider timeouts, serialization and the revision check.
    if (
      failure ||
      attempts() + cost > RESOURCE_LIMITS.providerAttempts ||
      deadline - Date.now() <= 25_000
    )
      throw new HistoryPending();
  }

  const fill = rangeLoader(publication, reserve);
  async function read({ series, date, single }: Probe) {
    checkResourceBudget();
    const day = toDayString(date);
    const points = (quotes[series.key] ??= {});
    if (
      !(day in points) &&
      (await fill(series, windowFor(day, publication), points))
    )
      progressed = true;
    if (!(day in points)) {
      reserve(1);
      const value = await single();
      points[day] = value === NO_DATA_FETCH_RESULT ? "empty" : value;
      progressed = true;
    }
    const price = points[day];
    return price === "empty" ? NO_DATA_FETCH_RESULT : (price ?? null);
  }

  return {
    publication,
    // One queue for all annual points and parallel booking conversions.
    // Reserve against the outer ledger, even inside nested shared work.
    probe(input: Probe): Promise<FetchRateResult> {
      const result = tail.then(() => {
        if (failure) throw failure;
        return read(input);
      });
      tail = result.then(
        () => {},
        (error: unknown) => {
          failure = error;
        },
      );
      return result;
    },
    stop() {
      failure ??= new HistoryPending();
      return tail;
    },
    progressed: () => progressed,
  };
}
