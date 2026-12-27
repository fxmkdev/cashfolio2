import {
  type HistoryMetric,
  isAreaHistoryMetric,
} from "@/shared/reporting/history-metric";
import { useCallback, useEffect, useRef, type RefObject } from "react";
import type {
  AgChartInstance,
  AgChartOptions,
  AgZoomEvent,
} from "ag-charts-community";
import type { HistoryPeriodMode } from "./-page-types";
import {
  getHistoryChartRange,
  toRangeBoundaryTimestamp,
  type HistoryChartDatum,
  type HistoryRangeSelection,
} from "./-chart-data";
import {
  historyPresets,
  getDefaultRangeButtonLabel,
  type HistoryPreset,
} from "./-range-controls";

type RangeArgs = {
  accountBookId: string;
  selectedMode: HistoryPeriodMode;
  selectedMetric: HistoryMetric;
  chartData: HistoryChartDatum[];
  isHistoryComplete?: boolean;
};
type RangeUpdate = Required<Omit<RangeArgs, "accountBookId">>;
type HistoryChart = AgChartInstance<AgChartOptions>;
type SavedRange = {
  book: string;
  mode: HistoryPeriodMode;
  selection: HistoryRangeSelection;
};

const activeClass = "ag-charts-toolbar__button--active";

function getRangeButtons(chart: HistoryChart) {
  const container = chart.getOptions().container;
  if (!(container instanceof HTMLElement)) return [];
  const buttons = container.querySelectorAll<HTMLElement>(
    ".ag-charts-range-buttons--buttons .ag-charts-toolbar__button",
  );
  return Array.from(buttons, (button) => ({
    button,
    active: button.classList.contains(activeClass),
    enabled: button.getAttribute("aria-disabled") === "false",
  }));
}

function getRangeZoom(
  rangeX: NonNullable<ReturnType<typeof getHistoryChartRange>>,
  selection: HistoryRangeSelection,
  { chartData, selectedMetric }: RangeUpdate,
) {
  if (typeof selection === "string" || isAreaHistoryMetric(selectedMetric))
    return { rangeX };

  // A flow axis reports whole periods. Restore the exact handle positions
  // only if they still refer to the same set of periods after backfill.
  const { flow } = selection;
  if (
    flow &&
    flow.first === chartData[0].periodValue &&
    flow.last === chartData.at(-1)?.periodValue
  )
    return { ratioX: flow.ratioX };
  if (rangeX.start.value !== rangeX.end.value) return { rangeX };

  // A single bar has one date, but AG Charts requires distinct range
  // endpoints. Place the handles just inside its equal-width unit-time
  // band so rounding at either boundary can't include a neighboring bar.
  const index = chartData.findIndex(
    (point) => point.periodStart.getTime() === rangeX.start.value,
  );
  if (index < 0) return { rangeX };
  const inset = 0.01;
  return {
    ratioX: {
      start: (index + inset) / chartData.length,
      end: (index + 1 - inset) / chartData.length,
    },
  };
}

async function applyRangeSelection(
  chart: HistoryChart,
  selection: HistoryRangeSelection,
  args: RangeUpdate,
): Promise<boolean> {
  let target;
  if (args.isHistoryComplete && typeof selection === "string") {
    const buttons = getRangeButtons(chart);
    // AG Charts renders buttons in configured order. Labels can be translated.
    const presets = historyPresets(args.selectedMode);
    if (buttons.length !== presets.length) return false;
    const all = buttons[presets.indexOf("All")];
    const preset = buttons[presets.indexOf(selection)];
    if (!preset || !all?.enabled) return false;
    target = preset.enabled ? preset : all;
    if (!preset.enabled) selection = "All";
  }
  const rangeX = getHistoryChartRange({
    chartData: args.chartData,
    selectedMetric: args.selectedMetric,
    periodMode: args.selectedMode,
    selection,
  });
  if (!rangeX) return false;
  const zoom = getRangeZoom(rangeX, selection, args);
  const matches = () => {
    const visible = chart.getState().zoom;
    // Two different navigator positions can include the same outer bars.
    if (
      zoom.ratioX &&
      (visible?.ratioX?.start !== zoom.ratioX.start ||
        visible.ratioX.end !== zoom.ratioX.end)
    )
      return false;
    return (
      toRangeBoundaryTimestamp(visible?.rangeX?.start) === rangeX.start.value &&
      toRangeBoundaryTimestamp(visible?.rangeX?.end) === rangeX.end.value
    );
  };

  // A highlighted preset alone doesn't guarantee that AG Charts has
  // applied its dates to the updated axis.
  if (target) {
    if (!target.active || !matches()) {
      target.button.click();
      await chart.waitForUpdate();
    }
    return target.button.classList.contains(activeClass) && matches();
  }
  if (!matches()) {
    await chart.setState({
      ...chart.getState(),
      zoom,
    });
    await chart.waitForUpdate();
  }
  return matches();
}

async function markBenchmarkRender(chart: HistoryChart, complete: boolean) {
  // Include the default zoom, toolbar update and a browser paint.
  await chart.waitForUpdate();
  window.requestAnimationFrame(() =>
    window.requestAnimationFrame(() => {
      if (!performance.getEntriesByName("history:chart").length)
        performance.mark("history:chart", {
          detail: chart.getState().zoom?.rangeX,
        });
      if (complete && !performance.getEntriesByName("history:complete").length)
        performance.mark("history:complete");
    }),
  );
}

function scheduleRangeApplication(
  chartRef: RefObject<HistoryChart | null>,
  saved: SavedRange,
  args: RangeUpdate,
) {
  let animationFrameId = 0;
  let cancelled = false;
  const applyRange = async (attemptsLeft: number) => {
    const chart = chartRef.current;
    if (chart) {
      await chart.waitForUpdate();
      if (cancelled) return;
      if (await applyRangeSelection(chart, saved.selection, args)) {
        if (
          import.meta.env.MODE === "e2e" &&
          import.meta.env.VITE_HISTORY_BENCHMARK === "1" &&
          !cancelled
        )
          await markBenchmarkRender(chart, args.isHistoryComplete);
        return;
      }
    }
    if (!cancelled && attemptsLeft > 0)
      animationFrameId = window.requestAnimationFrame(() =>
        run(attemptsLeft - 1),
      );
  };
  const run = (attemptsLeft: number) =>
    void applyRange(attemptsLeft).catch((error: unknown) => {
      if (!cancelled)
        console.error("Failed to initialize History chart range.", error);
    });
  animationFrameId = window.requestAnimationFrame(() => run(4));
  return () => {
    cancelled = true;
    window.cancelAnimationFrame(animationFrameId);
  };
}

export function useDefaultHistoryChartRange({
  accountBookId,
  selectedMode,
  selectedMetric,
  chartData,
  isHistoryComplete = true,
}: RangeArgs) {
  const chartRef = useRef<HistoryChart | null>(null);
  const savedRange = useRef<SavedRange | null>(null);
  const rememberPreset = useCallback((preset: HistoryPreset) => {
    if (savedRange.current) savedRange.current.selection = preset;
  }, []);
  const rememberRange = useCallback(
    (event: AgZoomEvent) => {
      const saved = savedRange.current;
      const chart = chartRef.current;
      if (!chart || !saved || event.source !== "user-interaction") return;
      if (getRangeButtons(chart).some((button) => button.active)) return;
      const start = toRangeBoundaryTimestamp(event.rangeX?.start);
      const end = toRangeBoundaryTimestamp(event.rangeX?.end);
      const last = chartData.at(-1);
      if (start == null || end == null || !last) return;
      saved.selection = {
        start,
        end,
        flow: isAreaHistoryMetric(selectedMetric)
          ? undefined
          : {
              first: chartData[0].periodValue,
              last: last.periodValue,
              ratioX: event.ratioX,
            },
      };
    },
    [chartData, selectedMetric],
  );

  useEffect(() => {
    if (chartData.length === 0) return;

    if (
      savedRange.current?.book !== accountBookId ||
      savedRange.current.mode !== selectedMode
    )
      savedRange.current = {
        mode: selectedMode,
        book: accountBookId,
        selection: getDefaultRangeButtonLabel(selectedMode),
      };
    return scheduleRangeApplication(chartRef, savedRange.current, {
      chartData,
      selectedMetric,
      selectedMode,
      isHistoryComplete,
    });
  }, [
    accountBookId,
    chartData,
    selectedMode,
    selectedMetric,
    isHistoryComplete,
  ]);

  return { chartRef, rememberRange, rememberPreset };
}
