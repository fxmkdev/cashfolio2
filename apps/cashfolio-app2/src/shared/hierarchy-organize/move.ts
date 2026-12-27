import type { DisplayLanguage } from "@/i18n";
import { planAccountMove } from "../accounts/organize/move";
import { validateClassificationChange } from "../classification/classification-rules";
import { planStructuralMove } from "./structure";
import type {
  AssetClassOrganizeNode,
  OrganizeMove,
  OrganizeNode,
} from "./types";

export function planAssetClassMove(
  nodes: AssetClassOrganizeNode[],
  move: OrganizeMove,
  languages?: readonly DisplayLanguage[],
) {
  const next = planStructuralMove(nodes, move);
  // Only items that changed parents can introduce new sibling conflicts.
  // Validate against the final tree so two items moved together are checked.
  next.forEach((node, index) => {
    if (node.parentId !== nodes[index].parentId)
      validateClassificationChange(next, node, languages, nodes);
  });
  return next;
}

/** Domain policies run identically for browser previews and server writes. */
export function planOrganizeMove(
  nodes: OrganizeNode[],
  move: OrganizeMove,
  languages?: readonly DisplayLanguage[],
): OrganizeNode[] {
  if (
    nodes.every(
      (node): node is AssetClassOrganizeNode => node.nodeType === "assetClass",
    )
  )
    return planAssetClassMove(nodes, move, languages);
  const accounts = nodes.filter((node) => node.nodeType !== "assetClass");
  if (
    accounts.length !== nodes.length ||
    move.items.some((item) => item.nodeType === "assetClass")
  )
    throw new Error("Choose items from the same hierarchy.");
  const next = planAccountMove(accounts, {
    ...move,
    items: move.items.map((item) => {
      if (item.nodeType === "assetClass")
        throw new Error("Choose an account or group.");
      return { ...item, nodeType: item.nodeType };
    }),
  });
  return next === accounts ? nodes : next;
}
