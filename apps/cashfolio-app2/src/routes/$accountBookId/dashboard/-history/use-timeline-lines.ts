import { useMemo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Temporal } from "@/shared/temporal";
import { resolveCalendarRange } from "@/shared/reporting/calendar-range";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import { isHistoryScopedMetric } from "@/shared/reporting/history-scope";
import { type ContextSource, readContextPage } from "./context-page";
import { monthlySeries, sameHistorySnapshot } from "./annual-history";
import { useReportHistory } from "./use-report-history";
import type { Lines } from "./line-controls";
import { historyLineModel } from "./line-series";
import { type useLookback } from "./use-lookback";

type Timeline = ReturnType<typeof useLookback>;

// On a monthly view of an annual report, complete earlier years are already
// available. Only the first visible year's prefix and clipped edges can be missing.
export async function monthlyContributions(
  source: ContextSource,
  range: Pick<Timeline, "calendar" | "shown" | "cache">,
  signal: AbortSignal,
) {
  const { calendar, shown, cache } = range;
  const { report, index, span } = calendar;
  if (!shown || shown.from > report.to || shown.to < report.from) return [];
  const yearStart = shown.from.slice(0, 4) + "-01-01";
  const from = yearStart > report.from ? yearStart : report.from;
  const to = shown.to < report.to ? shown.to : report.to;
  const result = source.base.points.filter(
    (p) => p.periodEndDate.slice(0, 10) < from,
  );
  const first = index(from),
    last = index(to);
  for (let i = first; i <= last; i++) {
    const dates = span(i, i);
    if (dates.from < from) dates.from = from;
    if (dates.to > to) dates.to = to;
    const known = cache.get(i);
    if (
      known &&
      known.periodEndDate.slice(0, 10) === dates.to &&
      (known.periodStartDate?.slice(0, 10) ?? span(i, i).from) === dates.from
    ) {
      result.push(known);
      continue;
    }
    const end = Math.max(i, index(shown.from) - 1);
    const page = await readContextPage(
      source,
      calendar,
      { left: i, last: end },
      signal,
      { from: dates.from, to: span(end, end).to > to ? to : span(end, end).to },
    );
    if (!page) return null;
    result.push(...page);
    i = end;
  }
  return result;
}

export function useTimelineLines(
  source: ContextSource,
  range: Timeline,
  lines: Lines,
  currency: Intl.NumberFormat,
) {
  const { t } = useTranslation("reports");
  const { overview, view, base, locale, accountBookId, loadHistory } = source;
  const { calendar, shown, visible, monthly, cache } = range;
  const selection =
    isHistoryScopedMetric(view.metric) && view.scope !== "total"
      ? { metric: view.metric, scope: view.scope }
      : undefined;
  const timeline = useMemo(() => {
    const dates = shown ?? calendar.report;
    const multiYear =
      monthly && dates.from >= "1000"
        ? undefined
        : resolveCalendarRange({
            rangeUnit: calendar.unit,
            from: Temporal.PlainDate.from(dates.from),
            to: Temporal.PlainDate.from(dates.to),
          }).multiYear;
    return { ...overview, periodDateRange: dates, multiYear };
  }, [calendar, shown, overview, monthly]);
  const request = useReportHistory(
    { ...source, overview: timeline },
    "rolling",
    selection,
    !!lines?.rolling && !!shown,
  );
  const prior =
    request.data && !sameHistorySnapshot(base, request.data)
      ? { ...request, data: null }
      : request;
  const needsMonths =
    !!lines?.cumulative &&
    monthly &&
    !!overview.multiYear &&
    !monthlySeries(overview) &&
    !!shown;
  const load = useCallback(
    (signal: AbortSignal) =>
      monthlyContributions(
        { overview, view, base, locale, accountBookId, loadHistory },
        { calendar, shown, cache },
        signal,
      ),
    [
      overview,
      view,
      base,
      locale,
      accountBookId,
      loadHistory,
      calendar,
      shown,
      cache,
    ],
  );
  const extra = useGainLossRequest({
    enabled: needsMonths,
    scopeKey: JSON.stringify(shown ?? null),
    refreshKey: cache,
    load,
    errorMessage: t("historyFailed"),
  });
  const model = useMemo(() => {
    if (!lines || !shown || (!lines.rolling && !lines.cumulative)) return;
    const contributions = needsMonths
      ? (extra.data ?? [])
      : base.points.filter(
          (p) => p.periodEndDate.slice(0, 10) >= calendar.report.from,
        );
    return historyLineModel(
      timeline,
      view.metric,
      visible,
      prior.data?.points ?? [],
      {
        rolling: lines.rolling,
        cumulative: lines.cumulative,
        scope: view.scope,
        contributions,
      },
      currency,
      t,
    );
  }, [
    lines,
    shown,
    needsMonths,
    extra.data,
    base,
    calendar,
    timeline,
    view,
    visible,
    prior.data,
    currency,
    t,
  ]);
  return { prior, model, extra };
}
