import { moneyDivide, moneySubtract, toMoneyNumber } from "@/shared/money";
import type { PeriodBreakdownChartDatum } from "./-breakdown-chart-options";
import type { CategoryAverages } from "./-use-breakdown-averages";

export function withBreakdownComparisons(
  data: PeriodBreakdownChartDatum[],
  averages: CategoryAverages,
  currencyFormatter: Intl.NumberFormat,
  averageLabel: string,
  includeInactive: boolean,
): PeriodBreakdownChartDatum[] {
  const { locale, currency, minimumFractionDigits, maximumFractionDigits } =
    currencyFormatter.resolvedOptions();
  const signedAmount = new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits,
    maximumFractionDigits,
    signDisplay: "exceptZero",
  });
  const signedPercent = new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
    signDisplay: "exceptZero",
  });
  const byId = new Map(averages.rows.map(({ id, average }) => [id, average]));
  return data.map((datum) => {
    // A new category had zero activity in the prior years. A null value
    // indicates activity that could not be converted.
    const average =
      includeInactive && !byId.has(datum.id) ? 0 : byId.get(datum.id);
    if (average == null) return datum;
    const difference = moneySubtract(datum.amount, average);
    const amount = signedAmount.format(toMoneyNumber(difference));
    const percent =
      average > 0
        ? signedPercent.format(toMoneyNumber(moneyDivide(difference, average)))
        : null;
    return {
      ...datum,
      average,
      comparison: {
        averageLabel,
        average: currencyFormatter.format(average),
        difference: percent ? `${amount} (${percent})` : amount,
      },
    };
  });
}
