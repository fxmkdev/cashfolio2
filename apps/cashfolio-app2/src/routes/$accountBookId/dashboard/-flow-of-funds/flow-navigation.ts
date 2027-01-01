import type { FundNode } from "@/shared/reporting/flow-of-funds";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import type { useFlowState } from "./use-flow-state";
import {
  columnLimit,
  readFocus,
  type FlowGraph,
  type FlowItem,
  type FlowPaths,
  type ValuationMode,
} from "./chart-model";

export function focusGroup(paths: FlowPaths, item: FlowItem): FlowPaths {
  return { ...paths, focus: ["isolated", item.direction, ...item.path] };
}

export function back(paths: FlowPaths, graph: FlowGraph): FlowPaths {
  const parent = graph.ancestors.at(-2);
  // Skip the parent only if returning to the overview actually shows its children.
  if (!parent || graph.overviewExpanded.includes(parent.id))
    return { ...paths, focus: [] };
  return { ...paths, focus: [parent.direction, ...parent.path] };
}

export function navigateGroup(
  paths: FlowPaths,
  graph: FlowGraph,
  item: FlowItem,
  width: number,
): FlowPaths {
  const { direction, path } = item;
  if (graph.ancestors.length) {
    if (item.expanded) {
      if (readFocus(paths.focus).isolated) return back(paths, graph);
      if (path.length === 1) return { ...paths, [direction]: [], focus: [] };
      if (item.id === graph.ancestors.at(-1)?.id) return back(paths, graph);
      return { ...paths, focus: [direction, ...path.slice(0, -1)] };
    }
    return { ...paths, focus: [direction, ...path] };
  }
  if (item.expanded) return { ...paths, [direction]: [], focus: [] };
  const otherOpen = Array.from(graph.items.values()).some(
    (n) => n.expanded && n.direction !== direction,
  );
  if (path.length > 1 || columnLimit(width) < (otherOpen ? 5 : 4))
    return { ...paths, focus: [direction, ...path] };
  return { ...paths, [direction]: path, focus: [] };
}

const emptyPath: string[] = [];

// Keep the overview expansions while the focused Sankey uses its own
// inflows, outflows and drill path. Only the active scope changes.
export function sourceNavigation(
  { scope, paths, valuationMode }: ReturnType<typeof useFlowState>["state"],
  update: ReturnType<typeof useFlowState>["update"],
  sources: FundNode[],
  grouping: ReportingGrouping,
) {
  // Preserve existing Account Structure paths when adding Asset Class.
  const root =
    scope + ":" + (grouping === "accountStructure" ? "" : grouping + ":");
  const detail = root + "valuation:";
  const { path: focus } = readFocus(paths[root + "focus"]);
  const inDetail =
    valuationMode === "net" &&
    focus[0] === "valuation" &&
    sources.some((n) => n.id === "valuation" && n.children.length);
  const prefix = inDetail ? detail : root;
  const resetDetail = {
    [detail + "inflows"]: [],
    [detail + "outflows"]: [],
    [detail + "focus"]: [],
  };
  return {
    mode: valuationMode,
    inDetail,
    paths: {
      inflows: paths[prefix + "inflows"] ?? emptyPath,
      outflows: paths[prefix + "outflows"] ?? emptyPath,
      focus: paths[prefix + "focus"] ?? emptyPath,
    },
    onPaths(next: FlowPaths) {
      update({
        paths: {
          ...paths,
          [prefix + "inflows"]: next.inflows,
          [prefix + "outflows"]: next.outflows,
          [prefix + "focus"]: next.focus ?? [],
        },
      });
    },
    onDetail(open: boolean) {
      update({
        paths: {
          ...paths,
          ...resetDetail,
          [root + "focus"]: open ? ["valuation"] : [],
        },
      });
    },
    onMode(next: ValuationMode) {
      const nextPaths = { ...paths, ...resetDetail };
      if (focus[0] === "valuation" || focus[1] === "valuation")
        nextPaths[root + "focus"] = [];
      for (const side of ["inflows", "outflows"]) {
        if (nextPaths[root + side]?.[0] === "valuation")
          nextPaths[root + side] = [];
      }
      update({ valuationMode: next, paths: nextPaths });
    },
  };
}
