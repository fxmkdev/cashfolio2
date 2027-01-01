import { sameHistorySnapshot } from "./annual-history";
import { Temporal } from "@/shared/temporal";
import { getSelectedExplicitPeriodValue } from "@/shared/reporting/period";
import { isAreaHistoryMetric } from "@/shared/reporting/history-metric";
import {
  isHistoryScopedMetric,
  type HistoryViewSelection,
} from "@/shared/reporting/history-scope";
import {
  COMPARISON_YEARS,
  yearlyComparisons,
} from "@/shared/reporting/yearly-comparisons";
import { resourceFailure } from "@/shared/resources/resource-error";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import {
  matchesReportHistory,
  type ReportHistoryBatch,
} from "./monthly-history";
import {
  matchesScope,
  scopeKeys,
  type HistoryRequestProps,
} from "./use-report-history";
import { contextLabel } from "./yearly-history";

export type ContextSource = HistoryRequestProps & {
  base: ReportHistoryBatch;
  view: HistoryViewSelection;
};

function contextRequest(
  { accountBookId, overview, locale, view }: ContextSource,
  loaded: number,
  target: number,
  signal: AbortSignal,
) {
  const monthly = overview.selectedGranularity === "month";
  const metric =
    isHistoryScopedMetric(view.metric) && view.scope !== "total"
      ? view.metric
      : undefined;
  const pageSize = Math.min(target - loaded, monthly ? 24 : COMPARISON_YEARS);
  const end = overview.periodDateRange.to.slice(0, 10);
  const cursor = Temporal.PlainDate.from(end)
    .with({ day: 1 })
    .subtract({ months: loaded - 1 });
  const request = {
    data: {
      accountBookId,
      locale,
      includeValuation: true as const,
      pageSize,
      ...(monthly
        ? {
            granularity: "month" as const,
            before: cursor.toPlainYearMonth().toString(),
          }
        : {
            granularity: "year" as const,
            comparisonPeriod: getSelectedExplicitPeriodValue(overview),
            contextYearOffset: loaded - 1,
          }),
      ...(metric && { scopedMetric: metric, [scopeKeys[metric]]: view.scope }),
    },
    signal,
    fetch: fetchWithResourceErrors,
  };
  return { request, metric, cursor };
}

export async function readContextPage(
  source: ContextSource,
  loaded: number,
  target: number,
  signal: AbortSignal,
) {
  const { overview, locale, loadHistory, base, view } = source;
  if (!loadHistory) return null;
  const { request, metric, cursor } = contextRequest(
    source,
    loaded,
    target,
    signal,
  );
  const { granularity, pageSize } = request.data;
  let batch: ReportHistoryBatch;
  try {
    batch = await loadHistory(request);
  } catch (error) {
    if (resourceFailure(error)?.code === "history_revision_changed")
      return null;
    throw error;
  }
  signal.throwIfAborted();
  if (
    !overview.bookRevision ||
    batch.revision !== overview.bookRevision ||
    batch.referenceCurrency !== overview.referenceCurrency ||
    batch.points.length !== pageSize ||
    !matchesScope(batch, metric, view.scope) ||
    !sameHistorySnapshot(base, batch)
  )
    return null;
  if (granularity === "month") {
    const periodDateRange = {
      from: cursor.subtract({ months: pageSize }).toString(),
      to: cursor.subtract({ days: 1 }).toString(),
    };
    return matchesReportHistory({ ...overview, periodDateRange }, batch)
      ? batch.points
      : null;
  }
  return yearlyPage(batch, overview, locale, view, loaded, pageSize);
}

function yearlyPage(
  batch: ReportHistoryBatch,
  overview: ContextSource["overview"],
  locale: ContextSource["locale"],
  view: HistoryViewSelection,
  loaded: number,
  pageSize: number,
) {
  const windows = yearlyComparisons(
    overview.periodDateRange.to,
    overview.selectedGranularity === "rolling",
    overview.minBookingDate,
    loaded - 1,
    pageSize,
  );
  if (
    windows.length !== pageSize ||
    !batch.points.every(
      (p, i) =>
        p.periodValue === windows[i].periodValue &&
        p.periodEndDate.slice(0, 10) === windows[i].to,
    )
  )
    return null;
  const label = contextLabel(locale, isAreaHistoryMetric(view.metric));
  return batch.points.map((point, i) => ({
    ...point,
    periodStartDate: windows[i].from,
    periodLabel: label(windows[i].from, windows[i].to),
  }));
}
