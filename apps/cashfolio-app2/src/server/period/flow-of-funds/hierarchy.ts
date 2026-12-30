import {
  combine,
  displayStatus,
  rollup,
  type AllocationStatus,
  type Status,
} from "./allocation-status";
import {
  moneyRound2,
  moneySum,
  toMoney,
  type Money,
} from "../../../shared/money";
import type {
  FundAmounts,
  FundDirection,
  FundSourceIssues,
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
export type Entry = Account &
  AllocationStatus & {
    target?: FundNode["target"];
    amounts: Amounts;
    missing?: Set<FundDirection>;
  };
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
export function scopeState(trackMissing = false) {
  return {
    sources: new Map<string, Entry>(),
    trackMissing,
    externalMovementStatus: undefined as Status | undefined,
    missing: new Set<FundDirection>(),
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
export function skipSource(
  scope: ScopeState,
  signed: Money,
  account?: Account,
) {
  if (!scope.trackMissing || signed.isZero()) return;
  const direction = signed.isNegative() ? "outflows" : "inflows";
  scope.missing.add(direction);
  if (!account) return;
  row(scope.sources, account, "source");
  const source = scope.sources.get(account.id)!;
  (source.missing ??= new Set()).add(direction);
}

export function recordAllocation(
  scope: ScopeState,
  id: string,
  valued: boolean,
  field: "allocationStatus" | "valuationStatus" = "allocationStatus",
) {
  if (!scope.trackMissing) return;
  const entry = scope.allocation.get(id)!;
  entry[field] = combine(entry[field], valued ? "valued" : "unavailable");
}

// Gross amounts are exact and nonnegative. An offsetting pair still gives
// a valued movement even when the net is zero.
function sourceIssues(
  amounts: Amounts,
  missing?: Set<FundDirection>,
  children?: FundNode[],
  summary = false,
) {
  const issues: FundSourceIssues = {};
  for (const key of ["inflows", "outflows"] as const) {
    if (
      missing?.has(key) ||
      children?.some((child) => child.sourceIssues?.[key])
    ) {
      issues[key] = amounts[key].isZero() ? "unavailable" : "partial";
    }
  }
  if (!issues.inflows && !issues.outflows) return;
  if (!summary)
    issues.movement =
      amounts.inflows.isZero() && amounts.outflows.isZero()
        ? "unavailable"
        : "partial";
  return issues;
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

// Offsetting adjustments can be the only priced evidence for an
// incomplete valuation or change. Idle zeros have no activity status.
function needsValuationZeros(entries: Map<string, Entry>) {
  for (const { valuationStatus, changeStatus } of entries.values()) {
    if (valuationStatus && valuationStatus !== "valued") return true;
    if (changeStatus && changeStatus !== "valued") return true;
  }
  return false;
}

function hierarchy(
  entries: Map<string, Entry>,
  context: Context,
  grouping: ReportingGrouping,
  sources = false,
): FundNode[] {
  const retainValuationZeros = sources || needsValuationZeros(entries);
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
  })).filter((item) => {
    const entry = entries.get(item.accountId)!;
    return (
      !item.amount.isZero() ||
      entry.missing ||
      entry.allocationStatus ||
      (entry.valuationStatus && retainValuationZeros)
    );
  });
  const includeZero = items.some((item) => item.amount.isZero());
  const { hierarchy } = buildAllocationHierarchy({
    items,
    includeZero,
    retainSubcentAmounts: true,
    grouping,
    assetClasses: context.assetClasses,
    groupById: context.groupById,
  });
  function visit(node: BreakdownHierarchyNode<Money>): {
    state: AllocationStatus;
    node: FundNode;
    exact: Amounts;
  } {
    const children = node.children.map(visit);
    const entry =
      node.kind === "account"
        ? entries.get(node.id.slice("account:".length))
        : undefined;
    const exact = entry?.amounts ?? sum(children.map((c) => c.exact));
    const childNodes = children.map((c) => c.node);
    const issues = sources && sourceIssues(exact, entry?.missing, childNodes);
    const state = entry ?? rollup(children);
    const { allocationStatus, availableMovement } = state;
    return {
      exact,
      state,
      node: {
        ...displayStatus(state, exact.change),
        id: node.id,
        label: node.label,
        accountGroupPath: node.accountGroupPath,
        target: entry?.target,
        ...(sources && entry && leafWeights(entry, context)),
        children: childNodes,
        ...(issues && { sourceIssues: issues }),
        ...(allocationStatus &&
          allocationStatus !== "valued" && {
            allocationIssue: allocationStatus,
            ...(availableMovement &&
              !availableMovement.eq(exact.movement) && {
                availableMovement: moneyRound2(availableMovement).toNumber(),
              }),
          }),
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

function appendValuations(
  scope: ScopeState,
  context: Context,
  sources: FundSummary["sources"],
  valuation: Money,
) {
  const entries = new Map<string, Entry>();
  let valuationStatus: Status | undefined;
  for (const e of scope.allocation.values())
    valuationStatus = combine(valuationStatus, e.valuationStatus);
  for (const e of scope.allocation.values()) {
    // Include measured zeros beside missing quotes so that the valuation
    // subtree has the same priced siblings as the allocation hierarchy.
    if (
      e.amounts.valuation.isZero() &&
      (!e.valuationStatus || valuationStatus === "valued")
    )
      continue;
    const amounts = row(
      entries,
      e,
      e.target?.kind === "clearing" ? "clearing" : "valuation",
    );
    amounts.valuation = e.amounts.valuation;
    amounts.change = amounts.valuation;
    const entry = entries.get(e.id)!;
    entry.valuationStatus = entry.changeStatus = e.valuationStatus;
  }
  if (entries.size) {
    for (const grouping of ["accountStructure", "assetClass"] as const) {
      sources[grouping].push({
        id: "valuation",
        label: "Gains/Losses",
        ...displayStatus(
          { valuationStatus, changeStatus: valuationStatus },
          valuation,
        ),
        ...display({ ...empty(), valuation, change: valuation }),
        children: hierarchy(entries, context, grouping, true),
      });
    }
  }
  return valuationStatus;
}

export function summarize(
  scope: ScopeState,
  context: Context,
  net: Money,
  canonical?: { valuation: Money; closing: Money },
): FundSummary {
  const sources = sum(Array.from(scope.sources.values(), (e) => e.amounts));
  const issues = sourceIssues(sources, scope.missing, undefined, true);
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
  const valuationStatus = appendValuations(
    scope,
    context,
    sourceNodes,
    valuation,
  );
  // All Funds uses the canonical overview metrics. Cash change combines
  // external settlements only (internal transfers cancel) with cash residuals.
  const changeStatus = combine(scope.externalMovementStatus, valuationStatus);
  const availableChange =
    !canonical && changeStatus === "partial"
      ? net.plus(accounts.valuation)
      : undefined;
  return {
    ...displayStatus(
      {
        valuationStatus,
        changeStatus: canonical ? undefined : changeStatus,
        availableChange,
      },
      change,
    ),
    ...display({ ...sources, opening, closing, movement, valuation, change }),
    ...(issues && { sourceIssues: issues }),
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
