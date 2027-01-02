import { toMoney, type Money } from "../../../shared/money";
import type {
  HistoryScopeOption,
  HistoryScopeSelection,
} from "../../../shared/reporting/history-scope";
import type { HistoryPointValuations } from "./period-history-point-metrics-valuation.server";
import type { HistoryMetricScopeFilter } from "./period-history-scopes.server";
import type { HistoryChild } from "./period-history-types";

// Walk each active account up to its immediate child under this parent.
// A missing price is activity, but never evidence of a priced zero.
export function historyChildren(
  {
    equityAggregation,
    activity,
  }: Pick<HistoryPointValuations, "equityAggregation" | "activity">,
  { metric, scope }: HistoryMetricScopeFilter,
  options: HistoryScopeOption[],
): HistoryChild[] {
  const byId = new Map(options.map((o) => [o.value, o]));
  const amounts =
    metric === "income"
      ? equityAggregation.incomeAmountByAccountId
      : equityAggregation.expenseAmountByAccountId;
  const sums = new Map<HistoryScopeSelection, Money>();
  const missing = new Set<HistoryScopeSelection>();
  for (const account of options) {
    if (account.kind !== "account") continue;
    let child: HistoryScopeOption | undefined = account;
    let remaining = byId.size;
    while (child?.parentValue && child.parentValue !== scope && remaining-- > 0)
      child = byId.get(child.parentValue);
    if (!child || (child.parentValue ?? "total") !== scope) continue;
    const id = account.value.slice("account:".length);
    const item = amounts.get(id);
    if (item)
      sums.set(
        child.value,
        (sums.get(child.value) ?? toMoney(0)).plus(item.amount),
      );
    if (activity?.skippedCategories.has(id)) missing.add(child.value);
  }
  return options
    .filter((o) => (o.parentValue ?? "total") === scope)
    .map((option) => {
      const amount = sums.get(option.value);
      return {
        option,
        amount: amount?.toString() ?? "0",
        ...(missing.has(option.value) && {
          issue: amount ? ("partial" as const) : ("unavailable" as const),
        }),
      };
    });
}
