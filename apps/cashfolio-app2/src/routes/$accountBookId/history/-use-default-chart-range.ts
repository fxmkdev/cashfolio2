import { useEffect, useRef } from "react";
import type { AgChartInstance, AgChartOptions } from "ag-charts-community";
import type { HistoryMetric, HistoryPeriodMode } from "./-page-types";
import { getHistoryDefaultRange, type HistoryChartDatum } from "./-chart-data";
import { getDefaultRangeButtonLabel } from "./-range-controls";

function findHistoryRangeButtons(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      ".ag-charts-range-buttons--buttons .ag-charts-toolbar__button",
    ),
  );
}

function clickRangeButtonByLabel(args: {
  container: HTMLElement;
  label: string;
}): boolean {
  const matchingButton = findHistoryRangeButtons(args.container).find(
    (button) => {
      const buttonLabel = button
        .querySelector(".ag-charts-toolbar__label")
        ?.textContent?.trim();
      return buttonLabel === args.label;
    },
  );

  if (!matchingButton) {
    return false;
  }

  matchingButton.click();
  return true;
}

type DefaultRangeArgs = {
  selectedMode: HistoryPeriodMode;
  selectedMetric: HistoryMetric;
  chartData: HistoryChartDatum[];
  isHistoryComplete?: boolean;
};
type RangeApplication = {
  chart: AgChartInstance<AgChartOptions>;
  mode: HistoryPeriodMode;
  initialized: boolean;
  buttonApplied: boolean;
};

async function applyDefaultRange(
  application: RangeApplication,
  args: DefaultRangeArgs,
  isCancelled: () => boolean,
): Promise<boolean> {
  const { chart } = application;
  if (!application.initialized) {
    // Options are reapplied after zoom events. Initialize through the state
    // API once so later redraws cannot overwrite the user's range.
    application.initialized = true;
    await chart.setState({
      ...chart.getState(),
      zoom: {
        rangeX: getHistoryDefaultRange({
          chartData: args.chartData,
          selectedMetric: args.selectedMetric,
          periodMode: args.selectedMode,
        }),
      },
    });
    if (isCancelled()) return true;
  }
  if (args.isHistoryComplete === false || application.buttonApplied)
    return true;
  const container = chart.getOptions().container;
  if (!(container instanceof HTMLElement)) return false;
  application.buttonApplied = clickRangeButtonByLabel({
    container,
    label: getDefaultRangeButtonLabel(args.selectedMode),
  });
  return application.buttonApplied;
}

async function markBenchmarkRender(
  chart: RangeApplication["chart"],
  complete: boolean,
) {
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

export function useDefaultHistoryChartRange({
  selectedMode,
  selectedMetric,
  chartData,
  isHistoryComplete = true,
}: DefaultRangeArgs) {
  const chartRef = useRef<AgChartInstance<AgChartOptions> | null>(null);
  const applicationRef = useRef<RangeApplication | null>(null);
  useEffect(() => {
    if (chartData.length === 0) return;

    let animationFrameId = 0;
    let cancelled = false;
    const applyRange = async (attemptsLeft: number) => {
      const chart = chartRef.current;
      if (chart) {
        await chart.waitForUpdate();
        if (cancelled) return;
        if (
          applicationRef.current?.chart !== chart ||
          applicationRef.current.mode !== selectedMode
        )
          applicationRef.current = {
            chart,
            mode: selectedMode,
            initialized: false,
            buttonApplied: false,
          };
        const applied = await applyDefaultRange(
          applicationRef.current,
          { chartData, selectedMetric, selectedMode, isHistoryComplete },
          () => cancelled,
        );
        if (applied) {
          if (
            import.meta.env.MODE === "e2e" &&
            import.meta.env.VITE_HISTORY_BENCHMARK === "1" &&
            !cancelled
          )
            await markBenchmarkRender(chart, isHistoryComplete);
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
  }, [chartData, selectedMode, selectedMetric, isHistoryComplete]);

  return chartRef;
}
