import type { TFunction } from "i18next";
import { sortAccountHierarchyNodes } from "@/shared/accounts/account-hierarchy-order";
import {
  historyMetricOptions,
  isHistoryMetric,
} from "@/shared/reporting/history-metric";
import type { TreeNodeData } from "@mantine/core";
import { reportingGroupingOptions } from "@/shared/reporting/reporting-grouping";
import {
  isHistoryScopedMetric,
  parseHistoryScopeSelection,
  type HistoryScopeOption,
  type HistoryScopeSelection,
  type HistoryScopedMetric,
  type HistoryViewSelection,
} from "@/shared/reporting/history-scope";

type HistoryScopeOptions = Record<HistoryScopedMetric, HistoryScopeOption[]>;

export function isHistoryGroupingBranch(value: string): boolean {
  return (
    value === "gainsLosses:grouping:accountStructure" ||
    value === "gainsLosses:grouping:assetClass"
  );
}

export function getHistoryViewTreeValue(
  selection: HistoryViewSelection,
): string {
  return `${selection.metric}:${selection.scope}`;
}

export function getHistoryViewTreeSelection(
  value: string | null,
  scopeOptions: HistoryScopeOptions,
): HistoryViewSelection | undefined {
  if (!value) return undefined;

  const separator = value.indexOf(":");
  const metric = value.slice(0, separator);
  const scope = parseHistoryScopeSelection(value.slice(separator + 1));
  if (!isHistoryMetric(metric) || !scope) return undefined;

  if (
    scope !== "total" &&
    (!isHistoryScopedMetric(metric) ||
      !scopeOptions[metric].some((option) => option.value === scope))
  ) {
    return undefined;
  }

  return { metric, scope };
}

export function buildHistoryViewTreeData(
  scopeOptions: HistoryScopeOptions,
  t: TFunction<string>,
  hierarchyOrder: Readonly<Record<string, number>> = {},
): TreeNodeData[] {
  return historyMetricOptions(t).map(({ value: metric, label }) => {
    function namespaceNode(
      node: TreeNodeData,
      branchLabel?: string,
    ): TreeNodeData {
      return {
        ...node,
        value: `${metric}:${node.value}`,
        nodeProps: {
          searchLabel: `${label} / ${branchLabel ? `${branchLabel} / ` : ""}${getHistoryScopeTreeSearchLabel(node)}`,
        },
        ...(node.children
          ? {
              children: node.children.map((child) =>
                namespaceNode(child, branchLabel),
              ),
            }
          : {}),
      };
    }

    const options = isHistoryScopedMetric(metric)
      ? scopeOptions[metric].filter((option) => option.value !== "total")
      : [];

    const groupedChildren =
      metric === "gainsLosses" && options.length > 0
        ? reportingGroupingOptions(t).map(
            ({ value: grouping, label: groupingLabel }) => ({
              value: `gainsLosses:grouping:${grouping}`,
              label: t("reports:byGroup", { grouping: groupingLabel }),
              nodeProps: {
                searchLabel: t("reports:metricGrouping", {
                  metric: label,
                  grouping: groupingLabel,
                }),
              },
              children: buildHistoryScopeTreeData(
                options.filter(
                  (option) => (option.grouping ?? "assetClass") === grouping,
                ),
                grouping === "accountStructure" ? hierarchyOrder : undefined,
              ).map((node) =>
                namespaceNode(
                  node,
                  t("reports:byGroup", { grouping: groupingLabel }),
                ),
              ),
            }),
          )
        : buildHistoryScopeTreeData(options, hierarchyOrder).map((node) =>
            namespaceNode(node),
          );

    return {
      value: getHistoryViewTreeValue({ metric, scope: "total" }),
      label,
      nodeProps: { searchLabel: label },
      ...(groupedChildren.length > 0 ? { children: groupedChildren } : {}),
    };
  });
}

export function getHistoryScopeTreeSearchLabel(node: TreeNodeData): string {
  return typeof node.nodeProps?.searchLabel === "string"
    ? node.nodeProps.searchLabel
    : String(node.label);
}

function resolveSafeParentValue(
  option: HistoryScopeOption,
  optionByValue: Map<HistoryScopeSelection, HistoryScopeOption>,
): HistoryScopeSelection | undefined {
  if (!option.parentValue || !optionByValue.has(option.parentValue)) {
    return undefined;
  }

  const visitedValues = new Set<HistoryScopeSelection>([option.value]);
  let currentValue: HistoryScopeSelection | undefined = option.parentValue;

  while (currentValue) {
    if (visitedValues.has(currentValue)) {
      return undefined;
    }

    visitedValues.add(currentValue);
    const currentOption = optionByValue.get(currentValue);
    currentValue = currentOption?.parentValue;
  }

  return option.parentValue;
}

function orderSiblings(
  siblings: TreeNodeData[],
  hierarchyOrder: Readonly<Record<string, number>>,
) {
  if (siblings.length < 2) return;
  // Keep generated entries (e.g. transfer clearing) in their original slots.
  const positions: number[] = [];
  const entries = siblings.flatMap((node, index) => {
    if (
      !/^(account|group):(?!(virtual|explicit-unattributed):)/.test(node.value)
    )
      return [];
    positions.push(index);
    return [
      {
        node,
        name: String(node.label),
        sortOrder: hierarchyOrder[node.value] ?? null,
      },
    ];
  });
  sortAccountHierarchyNodes(entries).forEach(({ node }, index) => {
    siblings[positions[index]] = node;
  });
}

export function buildHistoryScopeTreeData(
  options: HistoryScopeOption[],
  hierarchyOrder?: Readonly<Record<string, number>>,
): TreeNodeData[] {
  const optionByValue = new Map(
    options.map((option) => [option.value, option]),
  );
  const nodeByValue = new Map<HistoryScopeSelection, TreeNodeData>(
    options.map((option) => [
      option.value,
      {
        value: option.value,
        label: option.treeLabel ?? option.label,
        nodeProps: { searchLabel: option.label },
      },
    ]),
  );
  const roots: TreeNodeData[] = [];

  for (const option of options) {
    const node = nodeByValue.get(option.value);
    if (!node) {
      continue;
    }

    const parentValue = resolveSafeParentValue(option, optionByValue);
    const parentNode = parentValue ? nodeByValue.get(parentValue) : undefined;

    if (!parentNode) {
      roots.push(node);
      continue;
    }

    parentNode.children = parentNode.children ?? [];
    parentNode.children.push(node);
  }

  if (hierarchyOrder) {
    orderSiblings(roots, hierarchyOrder);
    for (const node of nodeByValue.values()) {
      if (node.children) orderSiblings(node.children, hierarchyOrder);
    }
  }
  return roots;
}
