import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { createChangeFormatter } from "../-history/yearly-history";
import type { BreakdownChartType, BreakdownType } from "./-breakdown-types";
import type { PeriodBreakdownChartDatum } from "./-breakdown-chart-options";
import type {
  BreakdownAverages,
  CategoryAverages,
} from "./-use-breakdown-averages";

export function useBreakdownComparisons({
  chartData,
  averages,
  currencyFormatter,
  monthly,
  selectedBreakdown,
  selectedChartType,
  sharedAverage,
}: {
  chartData: PeriodBreakdownChartDatum[];
  averages?: BreakdownAverages | null;
  currencyFormatter: Intl.NumberFormat;
  monthly: boolean;
  selectedBreakdown: BreakdownType;
  selectedChartType: BreakdownChartType;
  sharedAverage?: boolean;
}) {
  const { t } = useTranslation("reports");
  const averageLabel = monthly
    ? t("reports:averageColumn")
    : averages
      ? t("reports:yearlyAverage", { count: averages.count })
      : t("reports:historicalAverage");
  const side =
    selectedChartType === "bar" && selectedBreakdown !== "cashFlow"
      ? averages?.[selectedBreakdown]
      : undefined;
  const comparedData = useMemo(
    () =>
      side
        ? withBreakdownComparisons(
            chartData,
            side,
            currencyFormatter,
            averageLabel,
            !monthly,
            sharedAverage,
          )
        : chartData,
    [chartData, side, currencyFormatter, averageLabel, monthly, sharedAverage],
  );
  return { averageLabel, comparedData };
}

function withBreakdownComparisons(
  data: PeriodBreakdownChartDatum[],
  averages: CategoryAverages,
  currencyFormatter: Intl.NumberFormat,
  averageLabel: string,
  includeInactive: boolean,
  sharedAverage?: boolean,
): PeriodBreakdownChartDatum[] {
  const formatChange = createChangeFormatter(currencyFormatter);
  const byId = new Map(averages.rows.map(({ id, average }) => [id, average]));
  return data.map((datum) => {
    // A new category had zero activity in the prior years. A null value
    // indicates activity that could not be converted.
    const average =
      includeInactive && !byId.has(datum.id) ? 0 : byId.get(datum.id);
    if (datum.current === null || average == null) return datum;
    if (sharedAverage) return { ...datum, average };
    return {
      ...datum,
      average,
      comparison: {
        averageLabel,
        average: currencyFormatter.format(average),
        difference: formatChange(datum.amount, average),
      },
    };
  });
}
