import type { getPeriodOverview } from "@/server/period";
import type { reportLabels } from "@/shared/reporting/report-labels";
import type { FundSummary } from "@/shared/reporting/flow-of-funds";

type Overview = Awaited<ReturnType<typeof getPeriodOverview>>;
export function localizedOverview(
  overview: Overview,
  { tree, clearing }: ReturnType<typeof reportLabels>,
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
      assetBreakdown: {
        ...assetBreakdown,
        hierarchy: tree(assetBreakdown.hierarchy),
      },
      liabilityBreakdown: {
        ...liabilityBreakdown,
        hierarchy: tree(liabilityBreakdown.hierarchy),
      },
      gainsLossesBreakdown: {
        ...gainsLossesBreakdown,
        hierarchy: tree(gainsLossesBreakdown.hierarchy),
      },
    };
  }
  const { accountBreakdownsByGrouping, flowOfFunds } = overview;
  return {
    ...overview,
    cashFlowBreakdown: {
      ...overview.cashFlowBreakdown,
      hierarchy: tree(overview.cashFlowBreakdown.hierarchy),
    },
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
