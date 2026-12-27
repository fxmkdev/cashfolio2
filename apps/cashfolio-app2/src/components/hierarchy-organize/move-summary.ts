import type { TFunction } from "i18next";
import type {
  OrganizeMove,
  OrganizeNode,
} from "@/shared/hierarchy-organize/types";
import { descendants, organizePath } from "@/shared/hierarchy-organize/tree";

export function moveSummary(
  nodes: OrganizeNode[],
  next: OrganizeNode[],
  t: TFunction<"common">,
) {
  const changed = next.filter(
    (node, i) => node.isCashAccount !== nodes[i].isCashAccount,
  );
  return changed.length
    ? t("organize:cashChanged", { count: changed.length })
    : "";
}

export function dragMoveSummary(
  nodes: OrganizeNode[],
  next: OrganizeNode[],
  move: OrganizeMove,
  t: TFunction<"common">,
  labels?: ReadonlyMap<string, string>,
) {
  const destination = move.parentId
    ? organizePath(nodes, move.parentId, labels)
    : t("topLevel");
  const anchor =
    (move.anchorId && labels?.get(move.anchorId)) ??
    nodes.find((node) => node.id === move.anchorId)?.name;
  const countItems = move.items.length;
  const instruction =
    move.placement === "before"
      ? t("organize:moveBefore", { count: countItems, destination, anchor })
      : move.placement === "after"
        ? t("organize:moveAfter", { count: countItems, destination, anchor })
        : t("organize:moveInto", { count: countItems, destination });
  const included = new Set(
    move.items.flatMap((item) => [...descendants(nodes, item.id)]),
  );
  const archivedDescendants = nodes.filter(
    (node) =>
      included.has(node.id) &&
      node.isActive === false &&
      !move.items.some((item) => item.id === node.id),
  ).length;
  const count = included.size - move.items.length;
  const descendantsLabel = t("organize:descendants", { count });
  const details = nodes.some((node) => node.nodeType === "assetClass")
    ? t("organize:summary", {
        selection: instruction,
        descendants: descendantsLabel,
      })
    : t("organize:summaryArchived", {
        selection: instruction,
        descendants: descendantsLabel,
        archived: archivedDescendants,
      });
  return [details, moveSummary(nodes, next, t)].filter(Boolean).join(" ");
}
