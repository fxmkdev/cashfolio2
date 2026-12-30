import type { PeriodHistoryPoint } from "./period-history-types";
import type { HistoryPointValuations } from "./period-history-point-metrics-valuation.server";
import {
  hasGroupInPath,
  type HistoryMetricScopeFilter,
} from "./period-history-scopes.server";
import { buildFlowValuation } from "../overview/flow-valuation";
import { buildHistoryScopeTotals } from "../overview/period-overview-response";
import { classifyBalanceAccount } from "../balance-classification";
import type { PeriodGainsLossesBreakdownNode } from "../breakdown/period-gains-losses-breakdown";

type Issues = NonNullable<PeriodHistoryPoint["valuation"]>;

function balanceIssues(
  valuations: HistoryPointValuations,
  scope: string,
  issues: Issues,
) {
  const {
    assetLiabilityAccounts,
    endOfPeriodRawBalanceByAccountId,
    groupById,
  } = valuations.calculationContext;
  const { convertedBalanceByAccountId } = valuations.endOfPeriodBalanceStats;
  const missing = new Set<keyof Issues>();
  const valued = new Set<keyof Issues>();
  for (const account of assetLiabilityAccounts) {
    // A missing conversion preserves the native balance's side. Empty accounts
    // do not turn an entirely unpriced portfolio into a partial zero.
    const raw = endOfPeriodRawBalanceByAccountId.get(account.id);
    const side = classifyBalanceAccount(account.type, raw)?.side;
    if (!side) continue;
    const status =
      convertedBalanceByAccountId.get(account.id) == null ? missing : valued;
    status.add(side === "asset" ? "assets" : "liabilities");
    if (
      scope === "total" ||
      scope === `account:${account.id}` ||
      (scope.startsWith("group:") &&
        hasGroupInPath({
          accountGroupId: account.groupId,
          targetGroupId: scope.slice(6),
          groupById,
        }))
    )
      status.add("netWorth");
  }
  for (const metric of missing)
    issues[metric] = valued.has(metric) ? "partial" : "unavailable";
}

export function annualValuation(
  valuations: HistoryPointValuations,
  filter: HistoryMetricScopeFilter | undefined,
  gainHierarchies: PeriodGainsLossesBreakdownNode[][],
) {
  const {
    activity,
    incomplete,
    equityAggregation,
    cashFlowResult,
    calculationContext: { groupById },
  } = valuations;
  if (!activity || !incomplete) return;
  const issues: Issues = {};
  if (incomplete.balances)
    balanceIssues(
      valuations,
      filter?.metric === "netWorth" ? filter.scope : "total",
      issues,
    );
  if (incomplete.flows) {
    const flows = buildFlowValuation({
      activity,
      groupById,
      gainHierarchies,
      historyScopeTotals: {
        income: buildHistoryScopeTotals(
          equityAggregation.incomeAmountByAccountId,
          groupById,
        ),
        expenses: buildHistoryScopeTotals(
          equityAggregation.expenseAmountByAccountId,
          groupById,
        ),
        cashFlow: buildHistoryScopeTotals(
          cashFlowResult.cashFlowAmountByAccountId,
          groupById,
        ),
      },
    });
    for (const metric of [
      "income",
      "expenses",
      "cashFlow",
      "gainsLosses",
      "savings",
      "totalReturn",
    ] as const) {
      const issue =
        flows[metric]?.[filter?.metric === metric ? filter.scope : "total"];
      if (issue) issues[metric] = issue;
    }
  }
  return issues;
}
