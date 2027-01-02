import {
  toMoney,
  type Money,
  moneyAdd,
  moneyRound2,
  moneySum,
} from "../../../shared/money";
import { type AccountType } from "../../../.prisma-client/enums";
import { createGroupPathResolver } from "../../../shared/accounts/group-path";
import type { BreakdownHierarchyAccumulatorItem } from "../breakdown/period-breakdown-state";

import {
  parseHistoryScopeSelection,
  normalizeGainLossScope,
  type HistoryScopeOption,
  type HistoryScopeSelection,
  type HistoryScopedMetric,
} from "../../../shared/reporting/history-scope";
import type { PeriodGainsLossesBreakdownNode } from "../breakdown/period-gains-losses-breakdown";

import { isBalanceAccount } from "../../../shared/accounts/account-presentation";
import type { ReportingGrouping } from "../../../shared/reporting/reporting-grouping";

export type HistoryMetricScopeFilter = {
  breakdown?: true;
  metric: HistoryScopedMetric;
  scope: HistoryScopeSelection;
};

export function buildNetWorthHistoryScopeAmountMap(args: {
  accounts: Array<{
    id: string;
    name: string;
    groupId: string | null;
    type: AccountType;
  }>;
  convertedBalanceByAccountId: Map<string, Money | null>;
}) {
  const amountByAccountId = new Map<
    string,
    BreakdownHierarchyAccumulatorItem
  >();
  for (const account of args.accounts) {
    const convertedBalance = args.convertedBalanceByAccountId.get(account.id);
    if (!isBalanceAccount(account) || convertedBalance == null) continue;
    amountByAccountId.set(account.id, {
      accountId: account.id,
      accountName: account.name,
      groupId: account.groupId,
      amount: convertedBalance,
    });
  }

  return amountByAccountId;
}

/** Balance scopes include the complete hierarchy regardless of valuation or activity. */
export function buildNetWorthHistoryScopeOptions(args: {
  accounts: Array<{ id: string; name: string; groupId: string | null }>;
  groups: Array<{ id: string; name: string; parentGroupId: string | null }>;
}): HistoryScopeOption[] {
  const resolveGroupPath = createGroupPathResolver(args.groups);
  return [
    ...args.groups.map((group): HistoryScopeOption => ({
      value: `group:${group.id}`,
      label: resolveGroupPath(group.id),
      treeLabel: group.name,
      kind: "group",
      ...(group.parentGroupId
        ? { parentValue: `group:${group.parentGroupId}` as const }
        : {}),
    })),
    ...args.accounts.map((account): HistoryScopeOption => ({
      value: `account:${account.id}`,
      label: account.groupId
        ? `${resolveGroupPath(account.groupId)} / ${account.name}`
        : account.name,
      treeLabel: account.name,
      kind: "account",
      ...(account.groupId
        ? { parentValue: `group:${account.groupId}` as const }
        : {}),
    })),
  ];
}

export function hasGroupInPath(args: {
  accountGroupId: string | null;
  targetGroupId: string;
  groupById: Map<string, { parentGroupId: string | null }>;
}): boolean {
  let groupId = args.accountGroupId;
  const visitedGroupIds = new Set<string>();
  while (groupId) {
    if (groupId === args.targetGroupId) {
      return true;
    }
    if (visitedGroupIds.has(groupId)) {
      return false;
    }
    visitedGroupIds.add(groupId);
    groupId = args.groupById.get(groupId)?.parentGroupId ?? null;
  }

  return false;
}

function resolveScopedAmountFromMap(args: {
  amountByAccountId: Map<string, BreakdownHierarchyAccumulatorItem>;
  scope: HistoryScopeSelection;
  groupById: Map<string, { parentGroupId: string | null }>;
}): Money {
  if (args.scope === "total") {
    return moneyRound2(
      moneySum(
        Array.from(args.amountByAccountId.values(), (item) => item.amount),
      ),
    );
  }

  if (args.scope.startsWith("account:")) {
    const accountId = args.scope.slice("account:".length);
    return moneyRound2(
      args.amountByAccountId.get(accountId)?.amount ?? toMoney(0),
    );
  }

  const groupId = args.scope.slice("group:".length);
  let amount = moneySum([]);
  for (const item of args.amountByAccountId.values()) {
    if (
      hasGroupInPath({
        accountGroupId: item.groupId,
        targetGroupId: groupId,
        groupById: args.groupById,
      })
    ) {
      amount = moneyAdd(amount, item.amount);
    }
  }

  return moneyRound2(amount);
}

function findGainLossNodeByScope(args: {
  hierarchy: PeriodGainsLossesBreakdownNode[];
  scope: HistoryScopeSelection;
}): PeriodGainsLossesBreakdownNode | undefined {
  const nodes = [...args.hierarchy];
  while (nodes.length > 0) {
    const node = nodes.shift();
    if (!node) {
      continue;
    }

    if (node.id === args.scope) {
      return node;
    }

    nodes.push(...node.children);
  }

  return undefined;
}

function resolveScopedGainLossValue(args: {
  hierarchy: PeriodGainsLossesBreakdownNode[];
  scope: HistoryScopeSelection;
}): Money {
  if (args.scope === "total") {
    return moneyRound2(
      moneySum(args.hierarchy.map((node) => node.totalGainLoss)),
    );
  }

  return moneyRound2(
    findGainLossNodeByScope({
      hierarchy: args.hierarchy,
      scope: args.scope,
    })?.totalGainLoss ?? toMoney(0),
  );
}

export function resolveScopedMetricValue(args: {
  metricScopeFilter?: HistoryMetricScopeFilter;
  amountByMetric: Partial<
    Record<HistoryScopedMetric, Map<string, BreakdownHierarchyAccumulatorItem>>
  >;
  gainsLossesHierarchy?: PeriodGainsLossesBreakdownNode[];
  accountStructureGainsLossesHierarchy?: PeriodGainsLossesBreakdownNode[];
  allAccountGroups: Array<{
    id: string;
    name: string;
    parentGroupId: string | null;
  }>;
}): Money | undefined {
  if (!args.metricScopeFilter) {
    return undefined;
  }

  const parsedScope = parseHistoryScopeSelection(args.metricScopeFilter.scope);
  if (!parsedScope) {
    return undefined;
  }

  if (args.metricScopeFilter.metric === "gainsLosses") {
    const hierarchy =
      parsedScope.startsWith("account:") || parsedScope.startsWith("group:")
        ? (args.accountStructureGainsLossesHierarchy ?? [])
        : (args.gainsLossesHierarchy ?? []);
    return resolveScopedGainLossValue({
      hierarchy,
      scope: normalizeGainLossScope(
        parsedScope,
        buildHistoryGainLossScopeOptions({
          hierarchy,
        }),
      ),
    });
  }

  const amountByAccountId = args.amountByMetric[args.metricScopeFilter.metric];
  if (!amountByAccountId) {
    return undefined;
  }

  const groupById = new Map(
    args.allAccountGroups.map((group) => [
      group.id,
      { parentGroupId: group.parentGroupId },
    ]),
  );
  return resolveScopedAmountFromMap({
    amountByAccountId,
    scope: parsedScope,
    groupById,
  });
}

export function buildHistoryGainLossScopeOptions(args: {
  hierarchy: PeriodGainsLossesBreakdownNode[];
  grouping?: ReportingGrouping;
}): HistoryScopeOption[] {
  const options: HistoryScopeOption[] = [];

  const appendNodes = (
    nodes: PeriodGainsLossesBreakdownNode[],
    parentValue: HistoryScopeSelection | undefined,
    parentLabel: string | undefined,
  ) => {
    for (const node of nodes) {
      const value = node.id as HistoryScopeSelection;
      const label = parentLabel ? `${parentLabel} / ${node.label}` : node.label;
      options.push({
        value,
        label,
        kind: "gainLoss",
        grouping: args.grouping ?? "assetClass",
        ...(node.sortOrder !== undefined ? { sortOrder: node.sortOrder } : {}),
        treeLabel: node.label,
        ...(node.account
          ? {
              accountId: node.account.id,
              ...(args.grouping !== "accountStructure"
                ? { legacyValues: node.account.legacyScopes }
                : {}),
            }
          : {}),
        ...(parentValue ? { parentValue } : {}),
      });
      appendNodes(node.children, value, label);
    }
  };

  appendNodes(args.hierarchy, undefined, undefined);
  return options;
}

export function buildHistoryScopeOptions(args: {
  annualActivity?: import("../breakdown/category-activity").AccountActivity[];
  amountByAccountId: Map<string, BreakdownHierarchyAccumulatorItem>;
  allAccountGroups: Array<{
    id: string;
    name: string;
    parentGroupId: string | null;
  }>;
}): HistoryScopeOption[] {
  const items = args.annualActivity
    ? [
        ...args.amountByAccountId.values(),
        ...args.annualActivity.map(
          ({ accountId, accountName, accountGroupId }) => ({
            accountId,
            accountName,
            groupId: accountGroupId,
          }),
        ),
      ]
    : Array.from(args.amountByAccountId.values()).filter(
        (item) => !toMoney(item.amount).isZero(),
      );
  if (items.length === 0) {
    return [];
  }

  const resolveGroupPath = createGroupPathResolver(args.allAccountGroups);
  const groupById = new Map(
    args.allAccountGroups.map((group) => [
      group.id,
      {
        name: group.name,
        parentGroupId: group.parentGroupId,
      },
    ]),
  );
  const accountOptionByValue = new Map<
    HistoryScopeSelection,
    HistoryScopeOption
  >();
  const groupOptionByValue = new Map<
    HistoryScopeSelection,
    HistoryScopeOption
  >();

  for (const item of items) {
    const accountValue = `account:${item.accountId}` as const;
    const accountLabel = item.groupId
      ? `${resolveGroupPath(item.groupId)} / ${item.accountName}`
      : item.accountName;
    accountOptionByValue.set(accountValue, {
      value: accountValue,
      label: accountLabel,
      kind: "account",
      treeLabel: item.accountName,
      ...(item.groupId
        ? { parentValue: `group:${item.groupId}` as const }
        : {}),
    });

    if (!item.groupId) {
      continue;
    }

    let groupId: string | null = item.groupId;
    const visitedGroupIds = new Set<string>();
    while (groupId) {
      if (visitedGroupIds.has(groupId)) {
        break;
      }
      visitedGroupIds.add(groupId);
      const groupValue = `group:${groupId}` as const;
      const group = groupById.get(groupId);
      groupOptionByValue.set(groupValue, {
        value: groupValue,
        label: resolveGroupPath(groupId),
        kind: "group",
        treeLabel: group?.name ?? resolveGroupPath(groupId),
        ...(group?.parentGroupId
          ? { parentValue: `group:${group.parentGroupId}` as const }
          : {}),
      });
      groupId = group?.parentGroupId ?? null;
    }
  }

  return [
    ...groupOptionByValue.values(),
    ...accountOptionByValue.values(),
  ].toSorted(
    (left, right) =>
      left.label.localeCompare(right.label, "en") ||
      left.value.localeCompare(right.value, "en"),
  );
}
