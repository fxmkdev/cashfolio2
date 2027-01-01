import type { RefObject } from "react";
import type { AgChartInstance, AgChartOptions } from "ag-charts-community";

export type HistoryChart = AgChartInstance<AgChartOptions>;

// AG Charts has no API to restore the active preset. Keep the DOM lookup
// scoped to this chart and verify the configured buttons before clicking.
const activeClass = "ag-charts-toolbar__button--active";

export function getRangeButtons(chart: HistoryChart) {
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

export async function activateRangeButton(
  chart: HistoryChart,
  button: HTMLElement,
) {
  button.click();
  await chart.waitForUpdate();
  return button.classList.contains(activeClass);
}

// The native toolbar may become available a frame after the data update.
export function scheduleRangeApplication(
  chartRef: RefObject<HistoryChart | null>,
  apply: (chart: HistoryChart) => Promise<boolean>,
  onApplied?: (chart: HistoryChart) => Promise<void>,
) {
  let animationFrameId = 0;
  let cancelled = false;
  const applyRange = async (attemptsLeft: number) => {
    const chart = chartRef.current;
    if (chart) {
      await chart.waitForUpdate();
      if (cancelled) return;
      if (await apply(chart)) {
        if (!cancelled) await onApplied?.(chart);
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
