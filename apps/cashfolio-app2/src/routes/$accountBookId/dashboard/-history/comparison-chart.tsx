import { Group, Text, ColorSwatch } from "@mantine/core";
import type { TFunction } from "i18next";
import type {
  AgCartesianChartOptions,
  AgBarSeriesOptions,
  AgLineSeriesOptions,
} from "ag-charts-community";
import type { DashboardChartThemeColors } from "@/components/charts/dashboard-chart-theme";
import {
  getHistoryMetricLabel,
  isAreaHistoryMetric,
} from "@/shared/reporting/history-metric";
import { formatHistoryActual } from "./summary";
import type { ReportHistoryBatch } from "./monthly-history";
import type { MetricValue, TimelinePoint } from "./metric-comparison";
import {
  monthlyHeading,
  reportOverlap,
  type HistoryCoverage,
} from "./point-navigation";

export function comparisonDisplay(
  metrics: NonNullable<ReportHistoryBatch["metrics"]>,
  colors: DashboardChartThemeColors,
  currency: Intl.NumberFormat,
  t: TFunction<string>,
) {
  const palette = [
    colors.incomeStrokeColor,
    colors.expenseStrokeColor,
    colors.netStrokeColor,
  ];
  const series = metrics.map(({ metric, option, summary, available }, i) => {
    const path = [getHistoryMetricLabel(metric, t)];
    if (option && metric === "gainsLosses")
      path.push(
        option.grouping === "accountStructure"
          ? t("reports:structureGroup")
          : t("reports:classGroup"),
      );
    if (option) path.push(option.label);
    return {
      key: "series" + i,
      label: path.join(" / "),
      color: palette[i],
      summary,
      available,
    };
  });
  const format = (value: MetricValue | undefined) =>
    value
      ? formatHistoryActual(value.amount, value.issue, currency, t)
      : t("reports:seriesUnavailable");
  return { series, format, balance: isAreaHistoryMetric(metrics[0].metric) };
}

export type ComparisonDisplay = ReturnType<typeof comparisonDisplay>;

export function ComparisonFigures({
  display,
  point,
}: {
  display: ComparisonDisplay;
  point?: TimelinePoint;
}) {
  return (
    <Group gap="md" wrap="wrap">
      {display.series.map(({ key, color, label, summary }, i) => (
        <Group key={key} gap={6} wrap="nowrap" miw={0}>
          <ColorSwatch size={10} color={color} style={{ flexShrink: 0 }} />
          <Text size="sm" style={{ overflowWrap: "anywhere" }}>
            {label} ·{" "}
            <Text span inherit fw={600}>
              {display.format(point ? point.valuesBySeries?.[i] : summary)}
            </Text>
          </Text>
        </Group>
      ))}
    </Group>
  );
}

export function comparisonOptions(
  options: AgCartesianChartOptions,
  display: ComparisonDisplay,
  yearly: boolean,
  overview: HistoryCoverage,
  locale: string,
  t: TFunction<string>,
): AgCartesianChartOptions {
  const { series, balance, format } = display;
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const heading = monthlyHeading(overview, locale);
  const tooltip = {
    renderer: ({ datum }: { datum: TimelinePoint }) => {
      const overlap = reportOverlap(datum, overview, locale);
      return {
        heading: balance
          ? date.format(new Date(datum.periodEndDate))
          : heading(datum),
        data: [
          ...series.map(({ label }, i) => ({
            label,
            value: format(datum.valuesBySeries?.[i]),
          })),
          ...(overlap
            ? [{ label: t("reports:historyReport"), value: overlap }]
            : []),
        ],
      };
    },
  };
  return {
    ...options,
    data: options.data?.map((point: TimelinePoint) => ({
      ...point,
      ...Object.fromEntries(
        series.map(({ key }, i) => {
          const value = point.valuesBySeries?.[i];
          return [
            key,
            value?.issue === "unavailable" ? null : (value?.amount ?? null),
          ];
        }),
      ),
    })),
    series: series
      .filter((item) => item.available)
      .map(({ key, label, color }) => {
        const common = {
          xKey: yearly ? "year" : "month",
          yKey: key,
          yName: label,
          tooltip,
        };
        return balance
          ? ({
              ...common,
              type: "line",
              stroke: color,
              strokeWidth: 2.5,
              marker: { enabled: true, fill: color, stroke: color, size: 6 },
            } satisfies AgLineSeriesOptions)
          : ({
              ...common,
              type: "bar",
              fill: color,
              stroke: color,
              widthRatio: 0.8,
            } satisfies AgBarSeriesOptions);
      }),
  };
}
