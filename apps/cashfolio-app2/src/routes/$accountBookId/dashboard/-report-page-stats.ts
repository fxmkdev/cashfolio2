import { reportAmount } from "./-amount-format";
import type { TFunction } from "i18next";
import type { getPeriodOverview } from "@/server/period";
import type { ReportDisplay } from "./-display";
import { isAreaHistoryMetric } from "@/shared/reporting/history-metric";
import type { StatCardData } from "./-period-stats-cards";

type PeriodOverview = Awaited<ReturnType<typeof getPeriodOverview>>;

export type ReportPageStatsModel = {
  statCards: StatCardData[];
  endOfPeriodStatCards: StatCardData[];
};

function getSavingsRateLabel(args: {
  income: number;
  savings: number;
  savingsRateFormatter: Intl.NumberFormat;
}): string {
  if (args.income === 0) {
    return "—";
  }

  const savingsRateRatio = args.savings / args.income;
  return args.savingsRateFormatter.format(savingsRateRatio);
}

function getGainLossLabel(amount: number, t: TFunction<string>): string {
  return amount >= 0 ? t("reports:gain") : t("reports:loss");
}

export function buildReportPageStats(
  args: {
    overview: PeriodOverview;
    display?: ReportDisplay;
    currencyFormatter: Intl.NumberFormat;
    savingsRateFormatter: Intl.NumberFormat;
  },
  t: TFunction<string>,
): ReportPageStatsModel {
  const { overview, currencyFormatter, savingsRateFormatter } = args;

  const gainsLossesLabel = getGainLossLabel(overview.stats.gainsLosses, t);
  const savingsRateLabel = getSavingsRateLabel({
    income: overview.stats.income,
    savings: overview.stats.savings,
    savingsRateFormatter,
  });
  const hasCashAccounts = overview.hasCashAccounts === true;

  const cardAmount = (value: number) => ({
    value: reportAmount(currencyFormatter, value, "card"),
    precise: currencyFormatter.format(value),
  });
  const statCards: StatCardData[] = [
    {
      id: "totalReturn",
      label: t("reports:totalReturn"),
      ...cardAmount(overview.stats.totalReturn),
      valueColor: overview.stats.totalReturn >= 0 ? "green" : "red",
    },
    {
      id: "savings",
      label: t("reports:savings"),
      ...cardAmount(overview.stats.savings),
      valueColor: overview.stats.savings >= 0 ? "green" : "red",
      secondaryValue: savingsRateLabel,
    },
    {
      id: "cashFlow",
      label: t("reports:cashFlow"),
      ...(hasCashAccounts
        ? cardAmount(overview.stats.cashFlow)
        : { value: "—", precise: "—" }),
      valueColor: hasCashAccounts
        ? overview.stats.cashFlow >= 0
          ? "green"
          : "red"
        : "dimmed",
    },
    {
      id: "income",
      label: t("reports:income"),
      ...cardAmount(overview.stats.income),
      valueColor: "green",
    },
    {
      id: "expenses",
      label: t("reports:expenses"),
      ...cardAmount(overview.stats.expenses),
      valueColor: "red",
    },
    {
      id: "gainsLosses",
      label: gainsLossesLabel,
      ...cardAmount(overview.stats.gainsLosses),
      valueColor: overview.stats.gainsLosses >= 0 ? "green" : "red",
    },
  ];

  const { display } = args;
  if (display) {
    for (const card of statCards) {
      if (isAreaHistoryMetric(card.id)) continue;
      const amount = display.flow(card.id);
      card.value = display.format(amount, "card");
      card.precise = display.format(amount, "standard");
      card.preciseDetail =
        card.id === "cashFlow" && !hasCashAccounts
          ? t("reports:noCashAccounts")
          : display.detail(amount);
      if (amount.value === null) card.valueColor = "dimmed";
      card.detail =
        amount.value === null
          ? card.preciseDetail
          : display.detail(amount, "card");
      if (amount.value === null && card.id === "gainsLosses")
        card.label = t("reports:gainLoss");
      if (card.id === "savings") {
        card.secondaryValue =
          display.savingsRate === null
            ? "—"
            : savingsRateFormatter.format(display.savingsRate);
        if (display.savingsRateIssue)
          card.secondaryValue += " · " + display.warning;
      }
    }
  }

  const endOfPeriodStatCards: StatCardData[] = [
    {
      id: "netWorth",
      label: t("reports:netWorth"),
      ...cardAmount(overview.stats.endOfPeriodNetWorth),
      valueColor: overview.stats.endOfPeriodNetWorth >= 0 ? "green" : "red",
    },
    {
      id: "assets",
      label: t("reports:assets"),
      ...cardAmount(overview.stats.endOfPeriodAssets),
      valueColor: overview.stats.endOfPeriodAssets >= 0 ? "green" : "red",
    },
    {
      id: "liabilities",
      label: t("reports:liabilities"),
      ...cardAmount(overview.stats.endOfPeriodLiabilities),
      valueColor: overview.stats.endOfPeriodLiabilities > 0 ? "red" : "green",
    },
  ];

  return {
    statCards,
    endOfPeriodStatCards,
  };
}
