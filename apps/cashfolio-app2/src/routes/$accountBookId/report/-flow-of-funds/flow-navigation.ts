import {
  columnLimit,
  type FlowGraph,
  type FlowItem,
  type FlowPaths,
} from "./chart-model";

export function back(
  paths: FlowPaths,
  graph: FlowGraph,
  width: number,
): FlowPaths {
  const parent = graph.ancestors.at(-2);
  // At the first focus level the previous overview already shows the parent.
  if (
    !parent ||
    (parent.path.length === 1 &&
      graph.ancestors.length === 2 &&
      paths[parent.direction][0] === parent.path[0] &&
      columnLimit(width) >= 4)
  )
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
      if (item.id === graph.ancestors.at(-1)?.id)
        return back(paths, graph, width);
      if (path.length === 1) return { ...paths, [direction]: [], focus: [] };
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
