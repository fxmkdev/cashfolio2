import type { FundNode, FundSummary } from "@/shared/reporting/flow-of-funds";
import { moneyRound2, moneySum } from "@/shared/money";

export type Direction = "inflows" | "outflows";
export type Ribbon = {
  id: string;
  from: string;
  to: string;
  size: number;
  label: string;
  direction: Direction;
  valuation: boolean;
  node?: FundNode;
  path: string[];
};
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
function valuationSize(node: FundNode, side: Direction): number {
  if (node.children.length)
    return moneySum(
      node.children.map((n) => valuationSize(n, side)),
    ).toNumber();
  return Math.max(0, side === "inflows" ? node.valuation : -node.valuation);
}
export function buildRibbons(
  summary: FundSummary,
  showValuation: boolean,
  paths: Record<Direction, string[]>,
) {
  const links: Ribbon[] = [];
  function add(
    direction: Direction,
    size: number,
    label: string,
    path: string[],
    valuation: boolean,
    node?: FundNode,
  ) {
    if (size <= 0) return;
    const id = JSON.stringify([direction, ...path]);
    links.push({
      id,
      from: direction === "inflows" ? id : "funds",
      to: direction === "inflows" ? "funds" : id,
      size,
      label,
      path,
      valuation,
      direction,
      node,
    });
  }
  for (const side of ["inflows", "outflows"] as const) {
    // Expand the selected branch in place. Other branches keep their weights.
    function visit(nodes: FundNode[], path: string[]) {
      for (const node of nodes) {
        const next = [...path, node.id];
        const valuation = next[0] === "valuation";
        if (valuation && !showValuation) continue;
        if (
          node.children.length &&
          next.every((id, i) => paths[side][i] === id)
        ) {
          visit(node.children, next);
          continue;
        }
        const size = valuation ? valuationSize(node, side) : node[side];
        const label =
          node.id === "valuation"
            ? side === "inflows"
              ? "Gains"
              : "Losses"
            : node.label;
        add(side, size, label, next, valuation, node);
      }
    }
    visit(summary.sources, []);
  }
  const net = moneyRound2(
    moneySum(
      links.map((link) =>
        link.direction === "inflows" ? link.size : -link.size,
      ),
    ),
  );
  add(
    net.gt(0) ? "outflows" : "inflows",
    net.abs().toNumber(),
    net.gt(0) ? "Increase" : "Decrease",
    [],
    false,
  );
  return { links, displayedChange: net.toNumber() };
}
