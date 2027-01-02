import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useGainLossRequest } from "@/hooks/use-gain-loss-request";
import {
  historyCalendar,
  rangePresets,
  sameDates,
  type Viewport,
  type Lookback,
  type Calendar,
  type Dates,
} from "./chart-range";
import {
  calendarPoints,
  missingPage,
  readContextPage,
  type ContextSource,
} from "./context-page";

export type Selection = Viewport | Lookback;

export function useLookbackSelection(
  { selectedPeriodValue, periodDateRange }: ContextSource["overview"],
  restored?: Selection,
) {
  const [selection, setSelection] = useState<Selection | undefined>(
    typeof restored === "object" && restored.preset === "Report"
      ? "Report"
      : restored,
  );
  const period = JSON.stringify([
    selectedPeriodValue,
    periodDateRange.from,
    periodDateRange.to,
  ]);
  const [previous, setPrevious] = useState(period);
  if (previous !== period) {
    setPrevious(period);
    setSelection(undefined);
  }
  return [selection, setSelection] as const;
}

export function pointsInRange(
  calendar: Calendar,
  cache: ReturnType<typeof calendarPoints>,
  dates: Dates,
) {
  const first = calendar.index(dates.from),
    last = calendar.index(dates.to);
  const points = [];
  for (let i = first; i <= last; i++) {
    const point = cache.get(i);
    if (!point) return [];
    points.push(point);
  }
  return points;
}

// The parent keys this component by book, report snapshot, grouping and scope.
export function useLookback(
  source: ContextSource,
  yearly: boolean,
  selection?: Selection,
) {
  const { t } = useTranslation("reports");
  const {
    overview,
    base,
    view,
    loadHistory,
    locale,
    accountBookId,
    breakdown,
  } = source;
  const calendar = useMemo(
    () => historyCalendar({ overview, base }, yearly),
    [overview, base, yearly],
  );
  const presets = useMemo(() => rangePresets(calendar, t), [calendar, t]);
  const target = useMemo(() => {
    if (typeof selection === "object") {
      const dates = calendar.snap(selection);
      const match = presets.find(
        (p) => p.value === selection.preset && sameDates(p.dates, dates),
      );
      return { ...dates, preset: match?.value };
    }
    const preset = presets.find((p) => p.value === selection) ?? presets[0];
    return { ...preset.dates, preset: preset.value };
  }, [calendar, selection, presets]);
  const [cache, setCache] = useState(() =>
    calendarPoints(calendar, breakdown ? [] : base.points),
  );
  // Keep the displayed points and cumulative prefix stable while the next
  // window arrives. Intermediate pages must not restart the line request.
  const [previous, setPrevious] = useState<
    { dates: Viewport; cache: typeof cache } | undefined
  >(() => {
    const initial = presets[0];
    if (!missingPage(calendar, cache, initial.dates))
      return { dates: { ...initial.dates, preset: initial.value }, cache };
    // A single report point can be available before its context loads.
    const dates = calendar.snap(calendar.report);
    if (!missingPage(calendar, cache, dates)) return { dates, cache };
  });
  const missing = useMemo(
    () => missingPage(calendar, cache, target),
    [calendar, cache, target],
  );
  const load = useCallback(
    async (signal: AbortSignal) =>
      missing
        ? readContextPage(
            {
              overview,
              base,
              view,
              loadHistory,
              locale,
              accountBookId,
              breakdown,
            },
            calendar,
            missing,
            signal,
          )
        : null,
    [
      overview,
      base,
      view,
      loadHistory,
      locale,
      accountBookId,
      breakdown,
      calendar,
      missing,
    ],
  );
  // On a grouping change there may be no verified window to revert to yet.
  const [paused, setPaused] = useState(false);
  const page = useGainLossRequest({
    enabled: !!missing && !paused,
    scopeKey: JSON.stringify(target),
    refreshKey: cache,
    load,
    errorMessage: t("historyFailed"),
  });
  if (page.data && missing) {
    const next = new Map(cache);
    page.data.forEach((point, i) => next.set(missing.left + i, point));
    setCache(next);
  }
  const unchanged =
    previous &&
    sameDates(previous.dates, target) &&
    previous.dates.preset === target.preset;
  if (!missing && !unchanged) setPrevious({ dates: target, cache });
  const displayingPrevious = missing || unchanged;
  const shown = displayingPrevious ? previous?.dates : target;
  const verifiedCache = displayingPrevious && previous ? previous.cache : cache;
  const visible = useMemo(
    () => (shown ? pointsInRange(calendar, verifiedCache, shown) : []),
    [calendar, verifiedCache, shown],
  );
  return {
    calendar,
    cache: verifiedCache,
    visible,
    presets,
    target,
    shown,
    page,
    monthly: !yearly,
    pause: () => setPaused(true),
    resume: paused ? () => setPaused(false) : undefined,
    restoring: !!missing,
  };
}
