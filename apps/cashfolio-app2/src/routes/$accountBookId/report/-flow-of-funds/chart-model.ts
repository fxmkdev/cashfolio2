import type {
  FundDirection,
  FundNode,
  FundSummary,
} from "@/shared/reporting/flow-of-funds";
import { moneyRound2, moneySum, toMoney, type Money } from "@/shared/money";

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

export type FlowItem = {
  id: string;
  label: string;
  direction: FundDirection;
  path: string[];
  amount: number;
  valuation: boolean;
  node?: FundNode;
  expanded: boolean;
  selected: boolean;
};
export type Ribbon = { from: string; to: string; size: number; item: FlowItem };
export type FlowPaths = Record<FundDirection, string[]> & { focus?: string[] };
export const directions = ["inflows", "outflows"] as const;
export const sideName = (side: FundDirection) =>
  side === "inflows" ? "Sources" : "Uses";

type Branch = {
  item: FlowItem;
  weight: Money;
  children: Branch[];
};

// Split gains and losses at the leaves, before offsetting siblings can cancel.
function branches(
  nodes: FundNode[],
  direction: FundDirection,
  showValuation: boolean,
  parent: string[] = [],
): Branch[] {
  return nodes.flatMap((node) => {
    const path = [...parent, node.id];
    const valuation = path[0] === "valuation";
    if (valuation && !showValuation) return [];
    const children = branches(node.children, direction, showValuation, path);
    const positive = direction === "inflows";
    const leaf = valuation
      ? Math.max(0, positive ? node.valuation : -node.valuation)
      : node[direction];
    const weight = node.children.length
      ? moneySum(children.map((c) => c.weight))
      : toMoney(node.weights?.[direction] ?? leaf);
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
                ? "Gains"
                : "Losses"
              : node.label,
          amount: valuation ? moneyRound2(weight).toNumber() : node[direction],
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

// Only the original scope links enter this calculation. Descendant links
// describe the same funds and must never contribute a second time.
function balance(roots: Branch[]) {
  const net = moneySum(
    roots.map(({ item, weight }) =>
      item.direction === "inflows" ? weight : weight.neg(),
    ),
  );
  if (!net.isZero()) {
    const amount = moneyRound2(net.abs()).toNumber();
    roots.push({
      children: [],
      weight: net.abs(),
      item: {
        id: "balance",
        path: [],
        label: net.gt(0) ? "Increase" : "Decrease",
        direction: net.gt(0) ? "outflows" : "inflows",
        amount,
        valuation: false,
        expanded: false,
        selected: false,
      },
    });
  }
  return moneyRound2(net).toNumber();
}

function graph(overviewExpanded: string[]) {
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
  function result(ancestors: FlowItem[], displayedChange: number) {
    return {
      links,
      items,
      density,
      rounded,
      ancestors,
      displayedChange,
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
  showValuation: boolean,
  paths: FlowPaths,
  width = Infinity,
) {
  const roots = directions.flatMap((side) =>
    branches(summary.sources, side, showValuation),
  );
  const displayedChange = balance(roots);
  const limit = columnLimit(width);
  const sides = overviewSides(roots, paths, limit);
  const graphData = graph(
    sides.flatMap(({ expanded }) => (expanded ? [expanded.item.id] : [])),
  );
  const [focusSide, ...focusPath] = paths.focus ?? [];
  const focus = groupPath(
    roots.filter((b) => b.item.direction === focusSide),
    focusPath,
  );
  const current = focus.at(-1);
  if (current) {
    const parent = limit >= 3 ? focus.at(-2) : undefined;
    const start = parent ?? current;
    graphData.items.set(start.item.id, {
      ...start.item,
      expanded: true,
      selected: true,
    });
    if (parent) graphData.stage(parent, parent.children, current);
    graphData.stage(current, current.children);
    return graphData.result(
      focus.map((b) => b.item),
      displayedChange,
    );
  }
  for (const side of sides) {
    graphData.stage(undefined, side.groups, side.expanded);
  }
  for (const { expanded } of sides) {
    if (expanded) graphData.stage(expanded, expanded.children);
  }
  return graphData.result([], displayedChange);
}
export type FlowGraph = ReturnType<typeof buildRibbons>;
