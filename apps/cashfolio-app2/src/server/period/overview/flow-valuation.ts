import type {
  ConversionIssue,
  FlowValuation,
} from "../../../shared/reporting/period-display";
import { type Money, toMoney } from "../../../shared/money";
import type { FundDirection } from "../../../shared/reporting/flow-of-funds";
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

function gainActivity() {
  return { missing: new Set<string>(), valued: new Set<string>() };
}

export function createFlowActivity() {
  const gains = {
    gainsLosses: gainActivity(),
    realizedGainLoss: gainActivity(),
    unrealizedGainLoss: gainActivity(),
  };
  const gainSources = new Map<string, GainSource>();
  return {
    valuedDirections: {
      savings: new Set<FundDirection>(),
      cashFlow: new Set<FundDirection>(),
    },
    skippedDirections: {
      savings: new Set<FundDirection>(),
      cashFlow: new Set<FundDirection>(),
    },
    skippedCategories: new Map<string, CategoryActivity>(),
    skippedCash: new Map<string, AccountActivity>(),
    gains,
    gainSources,
    recordGain(
      source: GainSource,
      valued: boolean,
      component: "realizedGainLoss" | "unrealizedGainLoss" = "realizedGainLoss",
    ) {
      const status = valued ? "valued" : "missing";
      gains.gainsLosses[status].add(source.accountId);
      gains[component][status].add(source.accountId);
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
  activity: ReturnType<typeof gainActivity>,
  hierarchies: PeriodGainsLossesBreakdownNode[][],
) {
  if (!activity.missing.size) return;
  const result: Issues = {
    total: activity.valued.size ? "partial" : "unavailable",
  };
  function visit(node: PeriodGainsLossesBreakdownNode): {
    missing: boolean;
    valued: boolean;
  } {
    const children = node.children.map(visit);
    const missing: boolean = node.account
      ? activity.missing.has(node.account.id)
      : children.some((c) => c.missing);
    const valued: boolean = node.account
      ? activity.valued.has(node.account.id)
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
  for (const metric of [
    "gainsLosses",
    "realizedGainLoss",
    "unrealizedGainLoss",
  ] as const) {
    const issues = gainIssues(activity.gains[metric], args.gainHierarchies);
    if (issues) result[metric] = issues;
  }
  if (incomeIssues) result.income = incomeIssues;
  if (expenseIssues) result.expenses = expenseIssues;
  if (cashIssues) result.cashFlow = cashIssues;
  const valuedSavings =
    Object.keys(income).length || Object.keys(expenses).length;
  if (incomeIssues || expenseIssues)
    result.savings = { total: valuedSavings ? "partial" : "unavailable" };
  if (result.savings || result.gainsLosses)
    result.totalReturn = {
      total:
        valuedSavings || activity.gains.gainsLosses.valued.size
          ? "partial"
          : "unavailable",
    };
  for (const metric of ["savings", "cashFlow"] as const) {
    const issues = result[metric];
    if (issues)
      for (const direction of activity.skippedDirections[metric])
        issues[direction] = activity.valuedDirections[metric].has(direction)
          ? "partial"
          : "unavailable";
  }
  return result;
}
