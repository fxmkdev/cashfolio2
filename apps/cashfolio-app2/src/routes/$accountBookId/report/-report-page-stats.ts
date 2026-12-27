import type { getPeriodOverview } from "@/server/period";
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

function getGainLossLabel(amount: number): string {
  return amount >= 0 ? "Gain" : "Loss";
}

export function buildReportPageStats(args: {
  overview: PeriodOverview;
  currencyFormatter: Intl.NumberFormat;
  savingsRateFormatter: Intl.NumberFormat;
}): ReportPageStatsModel {
  const { overview, currencyFormatter, savingsRateFormatter } = args;

  const gainsLossesLabel = getGainLossLabel(overview.stats.gainsLosses);
  const savingsRateLabel = getSavingsRateLabel({
    income: overview.stats.income,
    savings: overview.stats.savings,
    savingsRateFormatter,
  });
  const hasCashAccounts = overview.hasCashAccounts === true;

  const statCards: StatCardData[] = [
    {
      id: "totalReturn",
      label: "Total Return",
      value: currencyFormatter.format(overview.stats.totalReturn),
      valueColor: overview.stats.totalReturn >= 0 ? "green" : "red",
    },
    {
      id: "savings",
      label: "Savings",
      value: currencyFormatter.format(overview.stats.savings),
      valueColor: overview.stats.savings >= 0 ? "green" : "red",
      secondaryValue: savingsRateLabel,
    },
    {
      id: "cashFlow",
      label: "Cash Flow",
      value: hasCashAccounts
        ? currencyFormatter.format(overview.stats.cashFlow)
        : "—",
      valueColor: hasCashAccounts
        ? overview.stats.cashFlow >= 0
          ? "green"
          : "red"
        : "dimmed",
    },
    {
      id: "income",
      label: "Income",
      value: currencyFormatter.format(overview.stats.income),
      valueColor: "green",
    },
    {
      id: "expenses",
      label: "Expenses",
      value: currencyFormatter.format(overview.stats.expenses),
      valueColor: "red",
    },
    {
      id: "gainsLosses",
      label: gainsLossesLabel,
      value: currencyFormatter.format(overview.stats.gainsLosses),
      valueColor: overview.stats.gainsLosses >= 0 ? "green" : "red",
    },
  ];

  const endOfPeriodStatCards: StatCardData[] = [
    {
      id: "netWorth",
      label: "Net Worth",
      value: currencyFormatter.format(overview.stats.endOfPeriodNetWorth),
      valueColor: overview.stats.endOfPeriodNetWorth >= 0 ? "green" : "red",
    },
    {
      id: "assets",
      label: "Assets",
      value: currencyFormatter.format(overview.stats.endOfPeriodAssets),
      valueColor: overview.stats.endOfPeriodAssets >= 0 ? "green" : "red",
    },
    {
      id: "liabilities",
      label: "Liabilities",
      value: currencyFormatter.format(overview.stats.endOfPeriodLiabilities),
      valueColor: overview.stats.endOfPeriodLiabilities > 0 ? "red" : "green",
    },
  ];

  return {
    statCards,
    endOfPeriodStatCards,
  };
}
