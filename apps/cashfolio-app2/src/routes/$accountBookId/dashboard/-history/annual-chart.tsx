import { HistoryFigures, type HistoryComparison } from "./figures";
import { toUtcPlainDate } from "@/shared/temporal-adapters";
import { Stack, Text, VisuallyHidden } from "@mantine/core";
import { memo } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { HistoryPlot, type ExploreHistory } from "./history-plot";
import type { HistoryViewSelection } from "@/shared/reporting/history-scope";
import { annualSummary, monthlySeries } from "./annual-history";
import { reportHistoryOptions } from "./monthly-history";
import type { HistoryRequestProps } from "./use-report-history";

type AnnualProps = HistoryViewSelection &
  Pick<HistoryRequestProps, "overview"> &
  Pick<
    Parameters<typeof reportHistoryOptions>[0],
    "points" | "lines" | "colors" | "currencyFormatter" | "locale"
  > & {
    seriesLabel: string;
    comparison?: HistoryComparison;
    explore?: ExploreHistory;
  };

function annualFigures(props: AnnualProps, t: TFunction<string>) {
  const { overview, points, metric, currencyFormatter, locale } = props;
  const { balance, amount, issue } = annualSummary(overview, points, props);
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    dateStyle: "medium",
  });
  const monthly = monthlySeries(overview);
  const year = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
    month: monthly ? "short" : undefined,
  });
  const labels = points.map((point) => {
    const end = new Date(point.periodEndDate);
    const first = point.periodStartDate;
    return first &&
      (monthly
        ? !first.endsWith("-01") ||
          toUtcPlainDate(end).daysInMonth !== toUtcPlainDate(end).day
        : !first.endsWith("-01-01") ||
          point.periodEndDate.slice(5, 10) !== "12-31")
      ? date.formatRange(new Date(first), end)
      : year.format(end);
  });
  const range =
    overview.multiYear &&
    "partialYears" in overview.multiYear &&
    overview.multiYear.partialYears
      ? date.formatRange(
          new Date(overview.periodDateRange.from),
          new Date(overview.periodDateRange.to),
        )
      : points.length === 1
        ? labels[0]
        : `${labels[0]}–${labels.at(-1)}`;
  const partial = t("reports:partialData");
  const format = (value: number | null) =>
    value === null ? "—" : currencyFormatter.format(value);
  const actuals = points.map((point, index) => {
    const status = point.valuation?.[metric];
    const heading = balance
      ? date.format(new Date(point.periodEndDate))
      : labels[index];
    const value = status === "unavailable" ? "—" : format(point[metric]);
    return {
      year: labels[index],
      heading,
      status,
      value: value + (status === "partial" ? ` · ${partial}` : ""),
    };
  });
  return { issue, actuals, range, amount };
}

export function annualChartModel(props: AnnualProps, t: TFunction<string>) {
  const figures = annualFigures(props, t);
  const { actuals } = figures;
  const options = reportHistoryOptions(
    {
      ...props,
      yearly: true,
      annual: true,
      annualLabels: actuals.map((a) => a.year),
    },
    t,
  );
  const series = options.series![0];
  const annualTooltip = ({ datum }: { datum: { year: string } }) => {
    const actual = actuals.find((item) => item.year === datum.year)!;
    return {
      heading: actual.heading,
      data: [{ label: props.seriesLabel, value: actual.value }],
    };
  };
  if (series.type === "area") {
    // Keep the shared balance symbol, including the Net Worth sign color.
    const renderBalance = series.tooltip?.renderer;
    series.tooltip = {
      ...series.tooltip,
      renderer: (params) => {
        const balance = renderBalance?.(params);
        return {
          ...(typeof balance === "object" && balance),
          ...annualTooltip(params),
        };
      },
    };
  } else {
    series.tooltip = { renderer: annualTooltip };
  }
  return { options, ...figures };
}

export const AnnualChart = memo(function AnnualChart(props: AnnualProps) {
  const { t } = useTranslation("reports");
  const { options, issue, actuals, range, amount } = annualChartModel(props, t);
  const years = (status: "partial" | "unavailable") =>
    actuals
      .filter((a) => a.status === status)
      .map((a) => a.year)
      .join(", ");
  const partial = years("partial");
  const missing = years("unavailable");
  return (
    <>
      <Stack gap="xs">
        <HistoryFigures
          overview={props.overview}
          metric={props.metric}
          comparison={props.comparison}
          seriesLabel={`${props.seriesLabel} (${range})`}
          currencyFormatter={props.currencyFormatter}
          current={amount ?? 0}
          issue={issue}
          range={range}
        />
        {issue === "partial" && (
          <Text c="orange" size="sm">
            {t("reports:incompleteTotals")}
          </Text>
        )}
        {partial && (
          <Text c="orange" size="sm">
            {t("reports:annualPartial", { years: partial })}
          </Text>
        )}
        {missing && (
          <Text c="orange" size="sm">
            {t("reports:annualMissing", { years: missing })}
          </Text>
        )}
        <VisuallyHidden>
          {actuals.map((a) => `${a.heading} · ${a.value}`).join(", ")}
        </VisuallyHidden>
      </Stack>
      <HistoryPlot {...props} options={options} />
    </>
  );
});
