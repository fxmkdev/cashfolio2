import { Group, Stack, Text, VisuallyHidden } from "@mantine/core";
import { useMemo } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { LocalizedChart } from "@/components/charts/localized-chart";
import type { HistoryViewSelection } from "@/shared/reporting/history-scope";
import { annualSummary } from "./annual-history";
import { reportHistoryOptions } from "./monthly-history";
import type { HistoryRequestProps } from "./use-report-history";

type AnnualProps = HistoryViewSelection &
  Pick<HistoryRequestProps, "overview"> &
  Pick<
    Parameters<typeof reportHistoryOptions>[0],
    "points" | "colors" | "currencyFormatter" | "locale"
  > & { seriesLabel: string };

export function annualChartModel(props: AnnualProps, t: TFunction<string>) {
  const { overview, points, metric, seriesLabel, currencyFormatter, locale } =
    props;
  const { balance, amount, average, issue } = annualSummary(
    overview,
    points,
    props,
  );
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    dateStyle: "medium",
  });
  const year = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    year: "numeric",
  });
  const labels = points.map((point) =>
    year.format(new Date(point.periodEndDate)),
  );
  const range =
    points.length === 1 ? labels[0] : `${labels[0]}–${labels.at(-1)}`;
  const partial = t("reports:partialData");
  const format = (value: number | null) =>
    value === null ? "—" : currencyFormatter.format(value);
  const primary = {
    label: balance
      ? `${t("reports:closingBalance")} (${date.format(new Date(overview.periodDateRange.to))})`
      : `${t("reports:total")} (${range})`,
    value: format(amount),
  };
  const line =
    average === null
      ? undefined
      : {
          label: t("reports:annualAverage", {
            range,
            number: new Intl.NumberFormat(locale).format(points.length),
          }),
          value: format(average) + (issue === "partial" ? ` · ${partial}` : ""),
        };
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
  const options = reportHistoryOptions(
    { ...props, yearly: true, annual: true, average },
    t,
  );
  const series = options.series![0];
  series.tooltip = {
    renderer: ({ datum }: { datum: { year: string } }) => {
      const actual = actuals.find((item) => item.year === datum.year)!;
      return {
        heading: actual.heading,
        data: [
          { label: seriesLabel, value: actual.value },
          ...(line ? [line] : []),
        ],
      };
    },
  };
  return { options, primary, line, issue, actuals, range };
}

export function AnnualChart(props: AnnualProps) {
  const { t } = useTranslation("reports");
  const {
    overview,
    points,
    metric,
    scope,
    seriesLabel,
    colors,
    currencyFormatter,
    locale,
  } = props;
  const { options, primary, line, issue, actuals, range } = useMemo(
    () =>
      annualChartModel(
        {
          overview,
          points,
          metric,
          scope,
          seriesLabel,
          colors,
          currencyFormatter,
          locale,
        },
        t,
      ),
    [
      overview,
      points,
      metric,
      scope,
      seriesLabel,
      colors,
      currencyFormatter,
      locale,
      t,
    ],
  );
  const years = (status: "partial" | "unavailable") =>
    actuals
      .filter((a) => a.status === status)
      .map((a) => a.year)
      .join(", ");
  const partial = years("partial");
  const missing = years("unavailable");
  return (
    <>
      <Stack
        gap="xs"
        role="group"
        aria-label={`${seriesLabel} (${range})`}
        aria-live="polite"
      >
        <Group gap="xl">
          {[primary, line].map(
            (figure) =>
              figure && (
                <div key={figure.label}>
                  <Text size="sm" c="dimmed">
                    {figure.label}
                  </Text>
                  <Text size="lg" fw={600}>
                    {figure.value}
                  </Text>
                </div>
              ),
          )}
        </Group>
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
      <LocalizedChart options={options} />
    </>
  );
}
