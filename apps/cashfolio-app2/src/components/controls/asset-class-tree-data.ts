import { nameAliases } from "@/shared/name-translations";
import type { TreeNodeData } from "@mantine/core";
import {
  classificationOptions,
  type ClassificationNode,
} from "../../shared/classification/asset-class";

export function buildAssetClassTreeData(
  nodes: readonly ClassificationNode[],
  labels?: ReadonlyMap<string, string>,
): TreeNodeData[] {
  const roots: TreeNodeData[] = [];
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const treeNodes = new Map<string, TreeNodeData>();

  for (const option of classificationOptions(nodes, labels)) {
    const node = byId.get(option.value)!;
    const treeNode: TreeNodeData = {
      value: node.id,
      label: labels?.get(node.id) ?? node.name,
      nodeProps: {
        searchLabel: option.label,
        ...(!node.usesDefaultName &&
        Object.keys(node.nameTranslations ?? {}).length
          ? { aliases: nameAliases(node) }
          : {}),
      },
    };
    treeNodes.set(node.id, treeNode);
    const parent = node.parentId ? treeNodes.get(node.parentId) : undefined;
    if (parent) {
      parent.children ??= [];
      parent.children.push(treeNode);
    } else {
      roots.push(treeNode);
    }
  }

  return roots;
}

export function filterAssetClassTreeNode(query: string, node: TreeNodeData) {
  const label = node.nodeProps?.searchLabel ?? node.label;
  return [label, ...(node.nodeProps?.aliases ?? [])].some((text) =>
    String(text).toLowerCase().includes(query.trim().toLowerCase()),
  );
}
