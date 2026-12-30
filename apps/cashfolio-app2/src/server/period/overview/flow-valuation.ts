import type {
  ConversionIssue,
  FlowValuation,
} from "../../../shared/reporting/period-display";
import { type Money, toMoney } from "../../../shared/money";
import type { PeriodGroupNode } from "../breakdown/period-breakdown-state";
import {
  activeRows,
  type AccountActivity,
  type CategoryActivity,
} from "../breakdown/category-activity";
import type {
  PeriodGainsLossesBreakdownNode,
  PeriodGainsLossesContribution,
} from "../breakdown/period-gains-losses-breakdown";

export type GainSource = Omit<
  PeriodGainsLossesContribution,
  "realizedGainLoss" | "unrealizedGainLoss"
>;

export function createFlowActivity() {
  const missingGains = new Set<string>();
  const valuedGains = new Set<string>();
  const gainSources = new Map<string, GainSource>();
  return {
    skippedCategories: new Map<string, CategoryActivity>(),
    skippedCash: new Map<string, AccountActivity>(),
    missingGains,
    valuedGains,
    gainSources,
    recordGain(source: GainSource, valued: boolean) {
      (valued ? valuedGains : missingGains).add(source.accountId);
      gainSources.set(source.accountId, source);
    },
  };
}
export type FlowActivity = ReturnType<typeof createFlowActivity>;

// Keep accounts with offsetting or skipped activity in both gain hierarchies.
// The zero is the converted subtotal only. Availability travels separately.
export function gainDisplayContributions(
  contributions: PeriodGainsLossesContribution[],
  activity?: FlowActivity,
) {
  if (!activity) return contributions;
  const represented = new Set(contributions.map((c) => c.accountId));
  const result = [...contributions];
  for (const source of activity.gainSources.values()) {
    if (!represented.has(source.accountId))
      result.push({
        ...source,
        realizedGainLoss: toMoney(0),
        unrealizedGainLoss: toMoney(0),
      });
  }
  return result;
}

type Issues = Record<string, ConversionIssue>;
type Scopes = Record<string, Money>;

function scopedIssues(
  skipped: AccountActivity[],
  valued: Scopes,
  groups: Map<string, PeriodGroupNode>,
) {
  if (!skipped.length) return;
  const result: Issues = {
    total: Object.keys(valued).length ? "partial" : "unavailable",
  };
  for (const { id } of activeRows(skipped, groups))
    result[id] = Object.hasOwn(valued, id) ? "partial" : "unavailable";
  return result;
}

function gainIssues(
  activity: FlowActivity,
  hierarchies: PeriodGainsLossesBreakdownNode[][],
) {
  if (!activity.missingGains.size) return;
  const result: Issues = {
    total: activity.valuedGains.size ? "partial" : "unavailable",
  };
  function visit(node: PeriodGainsLossesBreakdownNode): {
    missing: boolean;
    valued: boolean;
  } {
    const children = node.children.map(visit);
    const missing: boolean = node.account
      ? activity.missingGains.has(node.account.id)
      : children.some((c) => c.missing);
    const valued: boolean = node.account
      ? activity.valuedGains.has(node.account.id)
      : children.some((c) => c.valued);
    if (missing) result[node.id] = valued ? "partial" : "unavailable";
    return { missing, valued };
  }
  for (const roots of hierarchies) roots.forEach(visit);
  return result;
}

export function buildFlowValuation(args: {
  activity: FlowActivity;
  historyScopeTotals: { income: Scopes; expenses: Scopes; cashFlow: Scopes };
  groupById: Map<string, PeriodGroupNode>;
  gainHierarchies: PeriodGainsLossesBreakdownNode[][];
}): FlowValuation {
  const {
    activity,
    groupById,
    historyScopeTotals: { income, expenses, cashFlow },
  } = args;
  const skipped = Array.from(activity.skippedCategories.values());
  const result: FlowValuation = {};
  const incomeIssues = scopedIssues(
    skipped.filter((a) => a.equityAccountSubtype === "INCOME"),
    income,
    groupById,
  );
  const expenseIssues = scopedIssues(
    skipped.filter((a) => a.equityAccountSubtype === "EXPENSE"),
    expenses,
    groupById,
  );
  const cashIssues = scopedIssues(
    Array.from(activity.skippedCash.values()),
    cashFlow,
    groupById,
  );
  const gains = gainIssues(activity, args.gainHierarchies);
  if (incomeIssues) result.income = incomeIssues;
  if (expenseIssues) result.expenses = expenseIssues;
  if (cashIssues) result.cashFlow = cashIssues;
  if (gains) result.gainsLosses = gains;
  const valuedSavings =
    Object.keys(income).length || Object.keys(expenses).length;
  if (incomeIssues || expenseIssues)
    result.savings = { total: valuedSavings ? "partial" : "unavailable" };
  if (result.savings || gains)
    result.totalReturn = {
      total:
        valuedSavings || activity.valuedGains.size ? "partial" : "unavailable",
    };
  return result;
}
