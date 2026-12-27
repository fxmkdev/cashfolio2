import { LocalizedChart } from "@/components/charts/localized-chart";
import { ensureChartModulesRegistered } from "@/ag-chart-modules";
import type { useHistoryChartModel } from "./-use-chart-model";
import classes from "./-page-view.module.css";

ensureChartModulesRegistered();

export function HistoryChart({
  chartRef,
  chartOptions,
}: Pick<ReturnType<typeof useHistoryChartModel>, "chartRef" | "chartOptions">) {
  // AG Charts can retain stale navigator positions or collapse the viewport
  // when the date axis changes type or switches between month and year bands.
  const axis = chartOptions.axes?.x;
  const unit = axis?.type === "unit-time" ? axis.unit : undefined;
  const axisKey = typeof unit === "object" ? unit.unit : (unit ?? axis?.type);
  return (
    <LocalizedChart
      key={axisKey}
      ref={chartRef}
      options={chartOptions}
      className={classes.chart}
    />
  );
}
