import {
  columnLimit,
  type FlowGraph,
  type FlowItem,
  type FlowPaths,
} from "./chart-model";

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
