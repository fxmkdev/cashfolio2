import { reportAmount } from "../-amount-format";
import type { TFunction } from "i18next";
import type {
  FundDirection,
  FundNode,
  FundSummary,
} from "@/shared/reporting/flow-of-funds";
import { moneyRound2, moneySum, toMoney, type Money } from "@/shared/money";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import { getReportNodeLabel } from "../-breakdown/-account-label";

export function drill(nodes: FundNode[], path: string[]) {
  const ancestors: FundNode[] = [];
  for (const id of path) {
    const found = nodes.find((n) => n.id === id);
    if (!found?.children.length) break;
    ancestors.push(found);
    nodes = found.children;
  }
  return { nodes, ancestors };
}

export type ValuationMode = "exclude" | "net" | "gross";

export type FlowItem = {
  id: string;
  label: string;
  direction: FundDirection;
  path: string[];
  amount: number;
  valuation: boolean;
  node?: FundNode;
  opensValuation?: boolean;
  expanded: boolean;
  selected: boolean;
};
export type Ribbon = { from: string; to: string; size: number; item: FlowItem };
export type FlowPaths = Record<FundDirection, string[]> & { focus?: string[] };
// Keep the existing direction-first paths for ordinary responsive drill-downs.
// An explicit double-click also hides the parent and siblings on wide charts.
export function readFocus(path: string[] = []) {
  const isolated = path[0] === "isolated";
  return { isolated, path: isolated ? path.slice(1) : path };
}

export const directions = ["inflows", "outflows"] as const;
export function sideName(
  side: FundDirection,
  detail: boolean,
  t: TFunction<string>,
) {
  if (detail)
    return side === "inflows" ? t("reports:gains") : t("reports:losses");
  return side === "inflows" ? t("reports:sources") : t("reports:uses");
}

type Branch = {
  item: FlowItem;
  weight: Money;
  children: Branch[];
};

function leafWeight(
  node: FundNode,
  direction: FundDirection,
  valuation: boolean,
) {
  if (node.weights) return toMoney(node.weights[direction]);
  if (!valuation && node.netWeight === undefined)
    return toMoney(node[direction]);
  const amount = toMoney(node.netWeight ?? node.valuation);
  return direction === "inflows" ? amount : amount.neg();
}

// Split by direction at the leaves so separate accounts never cancel each other.
function branches(
  nodes: FundNode[],
  direction: FundDirection,
  valuation: boolean,
  parent: string[] = [],
  t: TFunction<string>,
): Branch[] {
  return nodes.flatMap((node) => {
    const path = [...parent, node.id];
    const children = branches(node.children, direction, valuation, path, t);
    const positive = direction === "inflows";
    const weight = node.children.length
      ? moneySum(children.map((c) => c.weight))
      : leafWeight(node, direction, valuation);
    if (!weight.gt(0)) return [];
    return [
      {
        children,
        weight,
        item: {
          id: JSON.stringify([direction, ...path]),
          node,
          path,
          direction,
          valuation,
          label:
            node.id === "valuation"
              ? positive
                ? t("reports:gains")
                : t("reports:losses")
              : getReportNodeLabel(node),
          amount: moneyRound2(weight).toNumber(),
          expanded: false,
          selected: false,
        },
      },
    ];
  });
}

function groupPath(roots: Branch[], path: string[]) {
  const groups: Branch[] = [];
  for (const id of path) {
    const found = roots.find((b) => b.item.node?.id === id);
    if (!found?.children.length) break;
    groups.push(found);
    roots = found.children;
  }
  return groups;
}

function netWeight(roots: Branch[]) {
  return moneySum(
    roots.map(({ item, weight }) =>
      item.direction === "inflows" ? weight : weight.neg(),
    ),
  );
}

// In the valuation view the net result leaves the hub for a gain, or
// enters it for a loss. In the funds overview those directions reverse.
function resultBranch(
  net: Money,
  kind: "overview" | "detail" | "change",
  t: TFunction<string>,
): Branch {
  const positive = net.gt(0);
  const opensValuation = kind === "overview";
  const incoming = kind === "overview" ? positive : !positive;
  const label =
    kind === "change"
      ? positive
        ? t("reports:increase")
        : t("reports:decrease")
      : positive
        ? t("reports:netGain")
        : t("reports:netLoss");
  return {
    children: [],
    weight: net.abs(),
    item: {
      id: opensValuation ? "net-valuation" : "balance",
      path: [],
      label,
      direction: incoming ? "inflows" : "outflows",
      amount: moneyRound2(net.abs()).toNumber(),
      valuation: kind !== "change",
      opensValuation,
      expanded: false,
      selected: false,
    },
  };
}

function hasNettedAccount(node: FundNode): boolean {
  return node.netWeight !== undefined || node.children.some(hasNettedAccount);
}

// Only original root links contribute to the balance. Descendants and
// the focused view each explain amounts already counted at that level.
function scopeLinks(
  summary: FundSummary,
  mode: ValuationMode | "detail",
  grouping: ReportingGrouping,
  t: TFunction<string>,
) {
  const detail = mode === "detail";
  const sources = summary.sources[grouping];
  const transactions = sources.filter((n) => n.id !== "valuation");
  const valuation = sources.find((n) => n.id === "valuation");
  const roots = detail
    ? []
    : directions.flatMap((side) =>
        branches(transactions, side, false, undefined, t),
      );
  // The valuation hub replaces the wrapper in detail. Build paths relative
  // to the visible roots so clicking a group and restoring it use the same IDs.
  function valuationSide(direction: FundDirection) {
    const groups =
      valuation && mode !== "exclude"
        ? branches(
            detail ? valuation.children : [valuation],
            direction,
            true,
            undefined,
            t,
          )
        : [];
    return { groups, weight: moneySum(groups.map((group) => group.weight)) };
  }
  const gains = valuationSide("inflows");
  const losses = valuationSide("outflows");
  const net = gains.weight.minus(losses.weight);
  if (mode === "net") {
    if (!net.isZero()) roots.push(resultBranch(net, "overview", t));
  } else {
    roots.push(...gains.groups, ...losses.groups);
  }
  const change = detail ? net : netWeight(roots);
  if (!change.isZero())
    roots.push(resultBranch(change, detail ? "detail" : "change", t));
  return {
    roots,
    detail,
    netted: !detail && transactions.some(hasNettedAccount),
    offsetting: mode === "net" && gains.weight.gt(0) && net.isZero(),
    gains: moneyRound2(gains.weight).toNumber(),
    losses: moneyRound2(losses.weight).toNumber(),
    displayedChange: moneyRound2(change).toNumber(),
    expectedChange: detail
      ? summary.valuation
      : mode === "exclude"
        ? summary.movement
        : summary.change,
  };
}

function graph(
  overviewExpanded: string[],
  totals: Omit<ReturnType<typeof scopeLinks>, "roots">,
) {
  const links: Ribbon[] = [];
  const items = new Map<string, FlowItem>();
  let density = 0;
  let rounded = false;
  function stage(
    parent: Branch | undefined,
    children: Branch[],
    expanded?: Branch,
  ) {
    const hub = parent?.item.id ?? "funds";
    const sum = moneySum(children.map((c) => c.item.amount));
    const target =
      parent?.item.amount ??
      moneyRound2(moneySum(children.map((c) => c.weight)));
    if (!sum.eq(target) || children.some((c) => c.item.amount === 0))
      rounded = true;
    density = Math.max(density, children.length);
    for (const child of children) {
      const item = {
        ...child.item,
        expanded: expanded === child,
        selected: expanded === child || (!!parent && !expanded),
      };
      const size = child.weight.toNumber();
      if (size <= 0) continue;
      items.set(item.id, item);
      const [from, to] =
        item.direction === "inflows" ? [item.id, hub] : [hub, item.id];
      links.push({ from, to, size, item });
    }
  }
  function result(ancestors: FlowItem[]) {
    return {
      links,
      items,
      density,
      rounded,
      ancestors,
      ...totals,
      overviewExpanded,
    };
  }
  return { items, stage, result };
}

export function columnLimit(width: number) {
  if (width >= 1000) return 5;
  if (width >= 780) return 4;
  if (width >= 550) return 3;
  return 2;
}

export function flowNodeLabel(
  item: FlowItem,
  format: Intl.NumberFormat,
  width: number,
  focused: boolean,
  qualifier = "",
  displayedAmount?: string,
) {
  const expandable = item.node?.children.length || item.opensValuation;
  const marker = expandable ? (item.expanded ? "▾ " : "▸ ") : "";
  const name = item.label + qualifier;
  if (
    columnLimit(width) < 3 ||
    !(focused || item.selected || item.opensValuation)
  )
    return marker + name;

  // AG Charts truncates from the end. Keep the amount before long child names.
  const amount = displayedAmount ?? reportAmount(format, item.amount, "chart");
  return item.selected && !item.expanded
    ? marker + amount + " · " + name
    : marker + name + " · " + amount;
}

function overviewSides(roots: Branch[], paths: FlowPaths, limit: number) {
  const sides = directions.map((side) => {
    const groups = roots.filter((b) => b.item.direction === side);
    return { groups, expanded: groupPath(groups, paths[side]).at(0) };
  });
  // Keep stored paths on resize. Suppress extra stages until they fit again.
  let available = limit - 3;
  for (const side of sides) {
    if (available <= 0) side.expanded = undefined;
    if (side.expanded) available--;
  }
  return sides;
}

export function buildRibbons(
  summary: FundSummary,
  mode: ValuationMode | "detail",
  paths: FlowPaths,
  t: TFunction<string>,
  width = Infinity,
  grouping: ReportingGrouping = "accountStructure",
) {
  const { roots, ...totals } = scopeLinks(summary, mode, grouping, t);
  const limit = columnLimit(width);
  const sides = overviewSides(roots, paths, limit);
  const graphData = graph(
    sides.flatMap(({ expanded }) => (expanded ? [expanded.item.id] : [])),
    totals,
  );
  const { isolated, path } = readFocus(paths.focus);
  const [focusSide, ...focusPath] = path;
  const focus = groupPath(
    roots.filter((b) => b.item.direction === focusSide),
    focusPath,
  );
  const current = focus.at(-1);
  if (current) {
    const parent = !isolated && limit >= 3 ? focus.at(-2) : undefined;
    const start = parent ?? current;
    graphData.items.set(start.item.id, {
      ...start.item,
      expanded: true,
      selected: true,
    });
    if (parent) graphData.stage(parent, parent.children, current);
    graphData.stage(current, current.children);
    return graphData.result(focus.map((b) => b.item));
  }
  for (const side of sides) {
    graphData.stage(undefined, side.groups, side.expanded);
  }
  for (const { expanded } of sides) {
    if (expanded) graphData.stage(expanded, expanded.children);
  }
  return graphData.result([]);
}
export type FlowGraph = ReturnType<typeof buildRibbons>;
