import { moneyDivide, moneySubtract, toMoneyNumber } from "@/shared/money";
import type { PeriodBreakdownChartDatum } from "./-breakdown-chart-options";
import type { CategoryAverages } from "./-use-breakdown-averages";

export function withMonthlyComparisons(
  data: PeriodBreakdownChartDatum[],
  averages: CategoryAverages,
  currencyFormatter: Intl.NumberFormat,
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
    const average = byId.get(datum.id);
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
        average: currencyFormatter.format(average),
        difference: percent ? `${amount} (${percent})` : amount,
      },
    };
  });
}
