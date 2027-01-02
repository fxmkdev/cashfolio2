import { LineStatus, type Lines } from "./line-controls";
import { useTimelineLines } from "./use-timeline-lines";
import { timelineOptions } from "./timeline-options";
import { HistoryFigures, type HistoryComparison } from "./figures";
import { HistoryRangeControls } from "./lookback-chart";
import { Group, VisuallyHidden, useMantineTheme } from "@mantine/core";
import { rangeLabel } from "@/shared/reporting/calendar-range";
import { reportDates } from "../-display";
import { useTranslation } from "react-i18next";
import { HistoryPlot, type ExploreHistory } from "./history-plot";
import { useMemo, useState } from "react";
import { useReportLabels } from "@/hooks/use-report-labels";
import { categoryModel, type CategorySeries } from "./category-series";
import { LookbackStatus } from "./lookback-status";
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
  breakdown?: boolean;
  cancelBreakdown?: () => void;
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
  const theme = useMantineTheme();
  const labels = useReportLabels();
  const [retained, setRetained] = useState<CategorySeries[]>([]);
  const { breakdown, drill } = props;
  const grouped = useMemo(
    () =>
      breakdown && visible.length
        ? categoryModel(visible, retained)
        : undefined,
    [visible, retained, breakdown],
  );
  const categories = useMemo(() => {
    if (!grouped || !drill) return;
    return {
      ...grouped,
      drill,
      label: (child?: HistoryScopeOption) =>
        child
          ? labels.labelFor(child.value, child.treeLabel ?? child.label)
          : t("reports:other"),
      colors: [
        theme.colors.blue[6],
        theme.colors.teal[6],
        theme.colors.grape[5],
        theme.colors.orange[5],
        theme.colors.gray[5],
      ],
    };
  }, [grouped, drill, theme, labels, t]);
  if (
    categories &&
    categories.series.some(
      (s, i) => s.option?.value !== retained[i]?.option?.value,
    )
  )
    setRetained(categories.series);
  const { prior, model, extra } = useTimelineLines(
    props,
    range,
    props.lines,
    currencyFormatter,
  );
  const summary = historySummary(overview, points, metric, option);
  const { from, to } = reportDates(
    overview.periodDateRange,
    overview.minBookingDate,
  );
  const options = useMemo(
    () =>
      timelineOptions(
        reportHistoryOptions(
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
        ),
        calendar,
        colors.incomeStrokeColor,
        locale,
      ),
    [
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
    ],
  );
  const change = (selection: Selection) => {
    explore?.discard?.();
    if (typeof selection === "object" && selection.preset === "Report")
      setLookback("Report");
    else setLookback(selection);
  };
  const viewport =
    typeof lookback === "object" && !restoring ? lookback : shown;
  return (
    <>
      <Group justify="space-between" gap="xs">
        {overview.multiYear ? (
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
        {shown && (
          <HistoryRangeControls
            shown={shown}
            calendar={calendar}
            locale={locale}
            onChange={change}
          />
        )}
      </Group>
      <LookbackStatus
        range={range}
        cancel={shown ? () => change(shown) : range.pause}
        resume={range.resume}
      />
      <LookbackStatus range={{ ...range, page: extra }} />
      <LineStatus prior={prior} model={model} yearly={yearly} />
      {shown && (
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
          range={{
            calendar,
            presets,
            shown,
            target: range.target,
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
      )}
      {model && (
        <VisuallyHidden aria-live="polite">
          {seriesLabel} · {model.description}
        </VisuallyHidden>
      )}
    </>
  );
}
