import { LineStatus, type Lines } from "./line-controls";
import {
  comparisonDisplay,
  comparisonOptions,
  ComparisonFigures,
} from "./comparison-chart";
import { useTimelineLines } from "./use-timeline-lines";
import { timelineOptions } from "./timeline-options";
import { HistoryFigures, type HistoryComparison } from "./figures";
import { HistoryRangeControls } from "./lookback-chart";
import { Group, Text, VisuallyHidden } from "@mantine/core";
import { rangeLabel } from "@/shared/reporting/calendar-range";
import { reportDates } from "../-display";
import { useTranslation } from "react-i18next";
import { HistoryPlot, type ExploreHistory } from "./history-plot";
import { useImperativeHandle, useMemo, type Ref } from "react";
import { UnavailablePeriods } from "./unavailable-periods";
import { useCategoryDisplay } from "./use-category-display";
import { HistoryPlaceholder } from "./lookback-status";
import { useLookback } from "./use-lookback";
import type { Selection } from "./use-lookback";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import { getHistoryMetricLabel } from "@/shared/reporting/history-metric";
import { type HistoryScopeOption } from "@/shared/reporting/history-scope";
import {
  reportHistoryOptions,
  type ReportHistoryBatch,
} from "./monthly-history";
import { historySummary } from "./summary";

import { AnnualFigures } from "./annual-chart";
import type { HistoryRequestProps } from "./use-report-history";

export type HistoryProps = HistoryRequestProps & {
  explore?: ExploreHistory;
  comparison?: HistoryComparison;
  view: import("./point-navigation").ReportSelection;
  keepVisibleRange?: Ref<() => void>;
  breakdown?: boolean;
  drill?: (child: HistoryScopeOption) => void;
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
};

type ChartProps = HistoryProps & {
  base: ReportHistoryBatch;
  lookback?: Selection;
  setLookback: (value: Selection) => void;
  yearly: boolean;
  lines: Lines;
  points: ReportHistoryBatch["points"];
  option?: HistoryScopeOption;
};

export function HistoryChart(props: ChartProps) {
  const {
    option,
    base: { metrics },
  } = props;
  const metric = metrics?.[0].metric ?? props.view.metric;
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

  const {
    explore,
    overview,
    yearly,
    points,
    comparison,
    currencyFormatter,
    locale,
    colors,
    lookback,
    setLookback,
  } = props;
  const range = useLookback(props, yearly, lookback);
  const { shown, calendar, visible, presets, restoring } = range;
  const categories = useCategoryDisplay(
    visible,
    props.breakdown ? props.drill : undefined,
  );
  const { prior, model, extra } = useTimelineLines(
    props,
    range,
    props.lines,
    currencyFormatter,
  );
  const display = useMemo(
    () => metrics && comparisonDisplay(metrics, colors, currencyFormatter, t),
    [metrics, colors, currencyFormatter, t],
  );
  const summary = historySummary(overview, points, metric, option);
  const { from, to } = reportDates(
    overview.periodDateRange,
    overview.minBookingDate,
  );
  const options = useMemo(() => {
    const options = reportHistoryOptions(
      {
        points: visible,
        overview,
        lines: model,
        categories,
        yearly,
        metric,
        seriesLabel,
        colors,
        currencyFormatter,
        locale,
      },
      t,
    );
    return timelineOptions(
      display
        ? comparisonOptions(options, display, yearly, overview, locale, t)
        : options,
      calendar,
      colors.incomeStrokeColor,
      locale,
      display?.balance,
    );
  }, [
    display,
    visible,
    overview,
    model,
    categories,
    yearly,
    metric,
    seriesLabel,
    colors,
    currencyFormatter,
    locale,
    t,
    calendar,
  ]);
  const change = (selection: Selection) => {
    explore?.discard?.();
    if (typeof selection === "object" && selection.preset === "Report")
      setLookback("Report");
    else setLookback(selection);
  };
  // A category action refers to the stack on screen. A pending or failed
  // page belongs to the old scope and must not move the replacement chart.
  useImperativeHandle(props.keepVisibleRange, () => () => {
    if (restoring && shown) change(shown);
  });
  const viewport =
    typeof lookback === "object" && !restoring ? lookback : shown;
  return (
    <>
      <Group justify="space-between" gap="xs">
        {display ? (
          <ComparisonFigures display={display} />
        ) : overview.multiYear ? (
          <AnnualFigures
            {...{
              overview,
              points,
              comparison,
              currencyFormatter,
              metric,
              seriesLabel,
              locale,
            }}
            scope={option?.value ?? "total"}
          />
        ) : (
          <HistoryFigures
            {...{
              overview,
              metric,
              comparison,
              seriesLabel,
              currencyFormatter,
            }}
            current={summary.closingBalance ?? summary.total}
            issue={summary.issue}
            range={rangeLabel("months", from, to, locale)}
          />
        )}
        <HistoryRangeControls
          shown={shown ?? range.target}
          pending={!shown}
          calendar={calendar}
          locale={locale}
          onChange={change}
        />
      </Group>
      <LineStatus prior={prior} extra={extra} model={model} yearly={yearly} />
      {categories && (
        <UnavailablePeriods
          points={visible}
          calendar={calendar}
          metric={metric}
          locale={locale}
        />
      )}
      {categories?.series.length === 0 && (
        <Text size="sm" c="dimmed">
          {metric === "income"
            ? t("reports:noIncome")
            : t("reports:noExpenses")}
        </Text>
      )}
      {shown ? (
        <HistoryPlot
          {...{
            options,
            colors,
            overview,
            locale,
            currencyFormatter,
            metric,
            seriesLabel,
          }}
          points={visible}
          categories={categories}
          display={display}
          range={{
            calendar,
            presets,
            shown,
            target: range.target,
            page: range.page,
            yearly,
            locale,
            onChange: change,
          }}
          explore={
            explore && {
              ...explore,
              lookback: shown.preset,
              viewport,
              restoring,
            }
          }
        />
      ) : (
        <HistoryPlaceholder
          request={range.page}
          yearly={yearly}
          cancel={range.pause}
          resume={range.resume}
          explore={!!explore}
        />
      )}
      {model && (
        <VisuallyHidden aria-live="polite">
          {seriesLabel} · {model.description}
        </VisuallyHidden>
      )}
    </>
  );
}
