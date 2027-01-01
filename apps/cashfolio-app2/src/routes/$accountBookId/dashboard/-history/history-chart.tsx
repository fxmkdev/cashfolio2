import { type HistoryLineModel } from "./line-series";
import { HistoryFigures, type HistoryComparison } from "./figures";
import { VisuallyHidden } from "@mantine/core";
import { rangeLabel } from "@/shared/reporting/calendar-range";
import { reportDates } from "../-display";
import { useTranslation } from "react-i18next";
import { HistoryPlot, type ExploreHistory } from "./history-plot";
import { useMemo } from "react";
import { LookbackStatus } from "./lookback-status";
import { useLookback } from "./use-lookback";
import type { Lookback } from "./chart-range";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { getHistoryMetricLabel } from "@/shared/reporting/history-metric";
import {
  type HistoryViewSelection,
  type HistoryScopeOption,
} from "@/shared/reporting/history-scope";
import {
  reportHistoryOptions,
  type ReportHistoryBatch,
} from "./monthly-history";
import { historySummary } from "./summary";
import { yearlySummary } from "./yearly-history";
import { AnnualChart } from "./annual-chart";
import type { HistoryRequestProps } from "./use-report-history";

export type HistoryProps = HistoryRequestProps & {
  explore?: ExploreHistory;
  comparison?: HistoryComparison;
  view: HistoryViewSelection;
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
};

type ChartProps = HistoryProps & {
  base: ReportHistoryBatch;
  lookback?: Lookback;
  setLookback: (value: Lookback) => void;
  yearsReady: boolean;
  lines?: HistoryLineModel;
  comparisons?: ReportHistoryBatch["points"];
  points: ReportHistoryBatch["points"];
  option?: HistoryScopeOption;
};

export function HistoryChart(props: ChartProps) {
  const {
    view: { metric },
    option,
  } = props;
  const { t } = useTranslation("reports");
  const path = [getHistoryMetricLabel(metric, t)];

  if (option && metric === "gainsLosses") {
    path.push(
      option.grouping === "accountStructure"
        ? t("reports:structureGroup")
        : t("reports:classGroup"),
    );
  }
  if (option) path.push(option.label);
  const seriesLabel = path.join(" / ");
  const chart = props.overview.multiYear ? (
    <AnnualChart
      explore={props.explore}
      comparison={props.comparison}
      lines={props.lines}
      overview={props.overview}
      points={props.points}
      colors={props.colors}
      currencyFormatter={props.currencyFormatter}
      locale={props.locale}
      metric={metric}
      scope={option?.value ?? "total"}
      seriesLabel={seriesLabel}
    />
  ) : (
    <ComparisonChart {...props} seriesLabel={seriesLabel} />
  );
  return (
    <>
      {chart}
      {props.lines && (
        <VisuallyHidden aria-live="polite">
          {seriesLabel} · {props.lines.description}
        </VisuallyHidden>
      )}
    </>
  );
}

function selectedMonthLabel(
  overview: HistoryProps["overview"],
  locale: HistoryProps["locale"],
) {
  if (overview.selectedGranularity !== "month") return undefined;
  const { from, to } = reportDates(
    overview.periodDateRange,
    overview.minBookingDate,
  );
  return rangeLabel("months", from, to, locale);
}

function ComparisonChart(props: ChartProps & { seriesLabel: string }) {
  const {
    lookback,
    setLookback,
    explore,
    overview,
    points,
    view: { metric },
    comparison,
    option,
    lines,
    comparisons,
    locale,
    seriesLabel,
    colors,
    currencyFormatter,
  } = props;
  const { t } = useTranslation("reports");
  const { summary, yearly } = useMemo(() => {
    const summary = historySummary(overview, points, metric, option);
    const yearly =
      comparisons &&
      yearlySummary(
        overview,
        metric,
        summary.closingBalance ?? summary.total,
        points[points.length - 1],
        comparisons,
        locale,
        summary.issue,
      );
    return { summary, yearly };
  }, [overview, points, metric, option, comparisons, locale]);
  const range = useLookback(
    props,
    yearly?.points ?? points,
    overview.selectedGranularity === "month" || (!!yearly && props.yearsReady),
    lookback,
  );
  const { visible, presets, target, shown } = range;
  const options = useMemo(
    () =>
      reportHistoryOptions(
        {
          points: visible,
          lines,
          overview,
          yearly: !!yearly,
          singleMonth: overview.selectedGranularity === "month",
          metric,
          seriesLabel,
          colors,
          currencyFormatter,
          locale,
        },
        t,
      ),
    [
      overview,
      visible,
      metric,
      yearly,
      lines,
      locale,
      seriesLabel,
      colors,
      currencyFormatter,
      t,
    ],
  );
  return (
    <>
      <HistoryFigures
        overview={overview}
        metric={metric}
        comparison={comparison}
        seriesLabel={seriesLabel}
        currencyFormatter={currencyFormatter}
        current={summary.closingBalance ?? summary.total}
        issue={summary.issue}
        range={yearly?.range ?? selectedMonthLabel(overview, locale)}
      />
      <LookbackStatus range={range} />
      <HistoryPlot
        range={
          presets.length > 1
            ? {
                presets,
                shown,
                target,
                onChange(value) {
                  explore?.discard?.();
                  setLookback(value);
                },
              }
            : undefined
        }
        {...{
          explore: explore && {
            ...explore,
            lookback: presets.find((p) => p.size === shown)?.value,
            restoring: target !== shown,
          },
          options,
          colors,
          overview,
          locale,
          currencyFormatter,
          metric,
          seriesLabel,
        }}
        points={visible}
      />
    </>
  );
}
