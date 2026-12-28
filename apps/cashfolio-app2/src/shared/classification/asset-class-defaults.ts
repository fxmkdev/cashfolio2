import type { DisplayLanguage } from "@/i18n";
import { defaultAssetClassNodes, type ClassificationNode } from "./asset-class";
import { classIssue, type ClassNameConflict } from "./classification-errors";
import { classNameConflict } from "./classification-rules";

const defaults = new Map(defaultAssetClassNodes.map((node) => [node.id, node]));

export function assetClassSource(node: {
  id: string;
  usesDefaultName: boolean;
  parentId?: string | null;
}) {
  const original = defaults.get(node.id);
  if (!original) return { source: "custom" } as const;
  const renamed = !node.usesDefaultName;
  const moved = (node.parentId ?? null) !== original.parentId;
  return {
    source: renamed || moved ? "customized" : "default",
    renamed,
    moved,
    original,
  } as const;
}

export type MissingClass = {
  node: ClassificationNode;
  conflict?: ClassNameConflict;
  blockedByParent: boolean;
};

/** The catalog lists parents before children, in each group's display order. */
export function missingAssetClasses(
  nodes: readonly ClassificationNode[],
  languages: readonly DisplayLanguage[],
) {
  const present = new Set(nodes.map((node) => node.id));
  const blocked = new Set<string>();
  const missing: MissingClass[] = [];
  for (const node of defaultAssetClassNodes) {
    if (present.has(node.id)) continue;
    const blockedByParent =
      node.parentId !== null && blocked.has(node.parentId);
    const conflict = classNameConflict(nodes, node, languages);
    if (blockedByParent || conflict) blocked.add(node.id);
    missing.push({ node, conflict, blockedByParent });
  }
  return missing;
}

/** Accept only the exact, still available selection. Never silently add a parent. */
export function planDefaultAdditions(
  nodes: readonly ClassificationNode[],
  languages: readonly DisplayLanguage[],
  ids: readonly string[],
) {
  const selected = new Set(ids);
  const nextOrder = new Map<string | null, number>();
  for (const { parentId, sortOrder } of nodes)
    nextOrder.set(
      parentId,
      Math.max(nextOrder.get(parentId) ?? 0, sortOrder + 1),
    );
  const additions: ClassificationNode[] = [];
  const available = new Set(nodes.map((node) => node.id));
  for (const { node, conflict } of missingAssetClasses(nodes, languages)) {
    if (!selected.has(node.id)) continue;
    if (conflict) throw conflict;
    if (node.parentId && !available.has(node.parentId))
      throw classIssue("assetClassParentMissing");
    const sortOrder = nextOrder.get(node.parentId) ?? 0;
    additions.push({ ...node, sortOrder });
    nextOrder.set(node.parentId, sortOrder + 1);
    available.add(node.id);
  }
  if (!ids.length || additions.length !== ids.length)
    throw classIssue("assetClassStale");
  return additions;
}
