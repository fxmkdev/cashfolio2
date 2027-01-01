import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import { contextCount, rangePresets, type Lookback } from "./chart-range";
import { readContextPage, type ContextSource } from "./context-page";
import type { ReportHistoryBatch } from "./monthly-history";

export function useLookbackSelection(
  { selectedPeriodValue, periodDateRange }: ContextSource["overview"],
  restored?: Lookback,
) {
  const [lookback, setLookback] = useState(restored);
  const period = JSON.stringify([
    selectedPeriodValue,
    periodDateRange.from,
    periodDateRange.to,
  ]);
  const [previousPeriod, setPreviousPeriod] = useState(period);
  if (previousPeriod !== period) {
    setPreviousPeriod(period);
    setLookback(undefined);
  }
  return [lookback, setLookback] as const;
}

// The card keeps the chosen preset across scope changes. This cache belongs
// only to the mounted chart for one metric, scope, mode and report snapshot.
export function useLookback(
  source: ContextSource,
  points: ReportHistoryBatch["points"],
  enabled: boolean,
  requested?: Lookback,
) {
  const { t } = useTranslation("reports");
  const { overview, view, base, loadHistory, accountBookId, locale } = source;
  const monthly = overview.selectedGranularity === "month";
  const count = enabled ? contextCount(overview, view.metric) : points.length;
  const presets = enabled ? rangePresets(monthly, count, t) : [];
  const initial = Math.min(monthly ? 12 : 3, count);
  const target = !enabled
    ? count
    : requested
      ? (presets.find((p) => p.value === requested)?.size ?? count)
      : initial;
  const [older, setOlder] = useState<ReportHistoryBatch["points"]>([]);
  const loaded = older.length + points.length;
  // The initial Yearly comparison can arrive after the selected point.
  const [lastShown, setShown] = useState<number>();
  const shown = enabled ? (lastShown ?? initial) : count;
  const load = useCallback(
    (signal: AbortSignal) =>
      readContextPage(
        { overview, view, base, loadHistory, accountBookId, locale },
        loaded,
        target,
        signal,
      ),
    [overview, view, base, loadHistory, accountBookId, locale, loaded, target],
  );
  // Fetch one bounded page at a time. A retry resumes at the missing page.
  const page = useGainLossRequest({
    enabled: enabled && loaded < target,
    scopeKey: String(target),
    refreshKey: older,
    load,
    errorMessage: t("historyFailed"),
  });
  if (page.data) setOlder([...page.data, ...older]);
  if (loaded >= target && shown !== target) setShown(target);
  const visible = useMemo(
    () => (!enabled ? points : [...older, ...points].slice(-shown)),
    [enabled, older, points, shown],
  );
  return { visible, presets, target, shown, page, monthly };
}
