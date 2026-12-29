import {
  moneyRound2,
  moneySum,
  toMoney,
  type Money,
} from "../../../shared/money";
import type {
  FundAmounts,
  FundNode,
  FundSummary,
} from "../../../shared/reporting/flow-of-funds";
import type { ReportingGrouping } from "../../../shared/reporting/reporting-grouping";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import { buildAllocationHierarchy } from "../breakdown/period-allocation-hierarchy";
import type { GainLossAccountAttribution } from "../breakdown/period-gain-loss-attribution";
import type { PeriodGroupNode } from "../breakdown/period-breakdown-state";
import type { BreakdownHierarchyNode } from "../../../shared/reporting/breakdown-hierarchy";

export type Amounts = Record<keyof FundAmounts, Money>;
export type Account = { id: string; name: string; groupId: string | null };
export type Entry = Account & { target?: FundNode["target"]; amounts: Amounts };
export function empty(): Amounts {
  return {
    opening: toMoney(0),
    closing: toMoney(0),
    inflows: toMoney(0),
    outflows: toMoney(0),
    movement: toMoney(0),
    valuation: toMoney(0),
    change: toMoney(0),
  };
}
const fields = Object.keys(empty()) as (keyof Amounts)[];
function sum(rows: Amounts[]) {
  const result = empty();
  for (const key of fields) result[key] = moneySum(rows.map((row) => row[key]));
  return result;
}
function display(row: Amounts): FundAmounts {
  return Object.fromEntries(
    fields.map((k) => [k, moneyRound2(row[k]).toNumber()]),
  ) as FundAmounts;
}
export function scopeState() {
  return {
    sources: new Map<string, Entry>(),
    allocation: new Map<string, Entry>(),
    partial: false,
    estimated: false,
  };
}
export type ScopeState = ReturnType<typeof scopeState>;
export function row(
  entries: Map<string, Entry>,
  account: Account,
  kind?: NonNullable<FundNode["target"]>["kind"],
) {
  return entries.getOrInsertComputed(account.id, () => ({
    id: account.id,
    name: account.name,
    groupId: account.groupId,
    amounts: empty(),
    target: kind ? { accountId: account.id, kind } : undefined,
  })).amounts;
}
export function addSource(scope: ScopeState, account: Account, value: Money) {
  const a = row(scope.sources, account, "source");
  if (value.gt(0)) a.inflows = a.inflows.plus(value);
  else a.outflows = a.outflows.minus(value);
  a.movement = a.movement.plus(value);
  a.change = a.movement;
}
type Context = {
  groupById: Map<string, PeriodGroupNode>;
  assetClasses: PeriodBaseData["assetClasses"];
  attribution: Map<string, GainLossAccountAttribution>;
};
function leafWeights(entry: Entry, context: Context) {
  const { inflows, outflows, valuation, movement } = entry.amounts;
  if (
    entry.target?.kind === "source" &&
    inflows.gt(0) &&
    outflows.gt(0) &&
    context.attribution.get(entry.id)?.kind === "account"
  ) {
    return { netWeight: movement.toString() };
  }
  const positive = inflows.plus(valuation.gt(0) ? valuation : 0);
  const negative = outflows.minus(valuation.lt(0) ? valuation : 0);
  if (positive.decimalPlaces() > 2 || negative.decimalPlaces() > 2)
    return {
      weights: { inflows: positive.toString(), outflows: negative.toString() },
    };
}

function hierarchy(
  entries: Map<string, Entry>,
  context: Context,
  grouping: ReportingGrouping,
  sources = false,
): FundNode[] {
  // Rank by gross activity to retain offsetting siblings, then roll up the
  // individual columns from exact leaves instead of adding displayed amounts.
  const items = Array.from(entries.values(), (e) => ({
    accountId: e.id,
    accountName: e.name,
    groupId: e.groupId,
    ...context.attribution.get(e.id),
    ...(e.target?.kind === "clearing" && grouping === "assetClass"
      ? {
          // The viewer adds the translated clearing group to the unit label.
          groupId: null,
          investmentGroup: context.attribution.get(e.id)?.investmentGroup ?? {
            key: "CURRENCY:" + e.name,
            label: e.name,
          },
        }
      : {}),
    amount: moneySum(fields.map((k) => e.amounts[k].abs())),
  })).filter((item) => !item.amount.isZero());
  const { hierarchy } = buildAllocationHierarchy({
    items,
    retainSubcentAmounts: true,
    grouping,
    assetClasses: context.assetClasses,
    groupById: context.groupById,
  });
  function visit(node: BreakdownHierarchyNode<Money>): {
    node: FundNode;
    exact: Amounts;
  } {
    const children = node.children.map(visit);
    const entry =
      node.kind === "account"
        ? entries.get(node.id.slice("account:".length))
        : undefined;
    const exact = entry?.amounts ?? sum(children.map((c) => c.exact));
    return {
      exact,
      node: {
        id: node.id,
        label: node.label,
        accountGroupPath: node.accountGroupPath,
        target: entry?.target,
        ...(sources && entry && leafWeights(entry, context)),
        children: children.map((c) => c.node),
        ...display(exact),
      },
    };
  }
  return hierarchy.map((n) => visit(n).node);
}

function sourceHierarchies(
  entries: Map<string, Entry>,
  context: Context,
): FundSummary["sources"] {
  const accountStructure = hierarchy(
    entries,
    context,
    "accountStructure",
    true,
  );
  // Cash can include both a balance account and an expense on the same
  // transaction. An account with no assigned class still has attribution.
  const categories = new Map<string, Entry>();
  const accounts = new Map<string, Entry>();
  for (const [id, entry] of entries) {
    const target = context.attribution.has(id) ? accounts : categories;
    target.set(id, entry);
  }
  const assetClass = accounts.size
    ? [
        ...hierarchy(categories, context, "accountStructure", true),
        ...hierarchy(accounts, context, "assetClass", true),
      ]
    : [...accountStructure];
  return { accountStructure, assetClass };
}

export function summarize(
  scope: ScopeState,
  context: Context,
  net: Money,
  canonical?: { valuation: Money; closing: Money },
): FundSummary {
  const sources = sum(Array.from(scope.sources.values(), (e) => e.amounts));
  const accounts = sum(Array.from(scope.allocation.values(), (e) => e.amounts));
  const movement = moneyRound2(net);
  const valuation = moneyRound2(canonical?.valuation ?? accounts.valuation);
  const closing = moneyRound2(canonical?.closing ?? accounts.closing);
  const opening = moneyRound2(accounts.opening);
  const change = movement.plus(valuation);
  const sourceNodes = sourceHierarchies(scope.sources, context);
  const allocation = {
    accountStructure: hierarchy(scope.allocation, context, "accountStructure"),
    assetClass: hierarchy(scope.allocation, context, "assetClass"),
  };
  const valuationEntries = new Map<string, Entry>();
  for (const e of scope.allocation.values()) {
    if (e.amounts.valuation.isZero()) continue;
    const amounts = row(
      valuationEntries,
      e,
      e.target?.kind === "clearing" ? "clearing" : "valuation",
    );
    amounts.valuation = e.amounts.valuation;
    amounts.change = amounts.valuation;
  }
  if (valuationEntries.size) {
    for (const grouping of ["accountStructure", "assetClass"] as const) {
      sourceNodes[grouping].push({
        id: "valuation",
        label: "Gains/Losses",
        ...display({ ...empty(), valuation, change: valuation }),
        children: hierarchy(valuationEntries, context, grouping, true),
      });
    }
  }
  return {
    ...display({ ...sources, opening, closing, movement, valuation, change }),
    afterFlow: opening.plus(movement).toNumber(),
    difference: closing.minus(opening).minus(change).toNumber(),
    allocationDifference: moneyRound2(accounts.movement)
      .minus(movement)
      .toNumber(),
    sourceDifference: moneyRound2(sources.inflows)
      .minus(moneyRound2(sources.outflows))
      .minus(movement)
      .toNumber(),
    estimated: scope.estimated,
    partial: scope.partial,
    sources: sourceNodes,
    allocation,
  };
}
