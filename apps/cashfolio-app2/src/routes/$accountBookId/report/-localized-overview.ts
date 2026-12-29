import type { getPeriodOverview } from "@/server/period";
import type { reportLabels } from "@/shared/reporting/report-labels";
import type { FundSummary } from "@/shared/reporting/flow-of-funds";

type Overview = Awaited<ReturnType<typeof getPeriodOverview>>;
export function localizedOverview(
  overview: Overview,
  { tree, clearing, labelFor }: ReturnType<typeof reportLabels>,
): Overview {
  function qualifyClearing(
    node: FundSummary["sources"]["assetClass"][number],
  ): typeof node {
    return {
      ...node,
      label:
        node.target?.kind === "clearing"
          ? [clearing, node.label].join(" / ")
          : node.label,
      children: node.children.map(qualifyClearing),
    };
  }
  function groupings(groups: FundSummary["sources"]) {
    return {
      accountStructure: tree(groups.accountStructure),
      assetClass: tree(groups.assetClass).map(qualifyClearing),
    };
  }
  function summary(value: FundSummary) {
    return {
      ...value,
      sources: groupings(value.sources),
      allocation: groupings(value.allocation),
    };
  }
  function breakdowns(
    value: Overview["accountBreakdownsByGrouping"]["assetClass"],
  ) {
    const { assetBreakdown, liabilityBreakdown, gainsLossesBreakdown } = value;
    return {
      assetBreakdown: localizeBreakdown(assetBreakdown),
      liabilityBreakdown: localizeBreakdown(liabilityBreakdown),
      gainsLossesBreakdown: {
        ...gainsLossesBreakdown,
        hierarchy: tree(gainsLossesBreakdown.hierarchy),
      },
    };
  }
  function localizeBreakdown<T extends Overview["expenseBreakdown"]>(value: T) {
    return {
      ...value,
      hierarchy: tree(value.hierarchy),
      ...(value.tableHierarchy && {
        tableHierarchy: tree(value.tableHierarchy),
      }),
      items: value.items.map((item) => ({
        ...item,
        label: labelFor(item.id, item.label),
      })),
    };
  }
  const { accountBreakdownsByGrouping, flowOfFunds } = overview;
  return {
    ...overview,
    expenseBreakdown: localizeBreakdown(overview.expenseBreakdown),
    incomeBreakdown: localizeBreakdown(overview.incomeBreakdown),
    cashFlowBreakdown: localizeBreakdown(overview.cashFlowBreakdown),
    accountBreakdownsByGrouping: {
      accountStructure: breakdowns(
        accountBreakdownsByGrouping.accountStructure,
      ),
      assetClass: breakdowns(accountBreakdownsByGrouping.assetClass),
    },
    flowOfFunds: {
      ...flowOfFunds,
      all: summary(flowOfFunds.all),
      cash: summary(flowOfFunds.cash),
    },
  };
}
