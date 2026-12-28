import { displayName, nameAliases } from "@/shared/name-translations";
import { isClassNameConflict } from "@/shared/classification/classification-errors";
import type { TFunction } from "i18next";
import type { GroupTreeOption } from "@/components/account-tree/group-tree-select";
import { planOrganizeMove } from "@/shared/hierarchy-organize/move";
import { compareOrganizeNodes } from "@/shared/hierarchy-organize/tree";
import type {
  OrganizeNode,
  OrganizeNodeRef,
} from "@/shared/hierarchy-organize/types";

export const TOP_LEVEL_DESTINATION = "__top_level__";

export function accountMoveLabels(
  nodes: readonly OrganizeNode[],
  language: string,
) {
  return new Map(nodes.map((node) => [node.id, displayName(node, language)]));
}

export function moveDestinationGroups(
  nodes: OrganizeNode[],
  items: OrganizeNodeRef[],
  showArchived: boolean,
  t?: TFunction<"common">,
  labels?: ReadonlyMap<string, string>,
): GroupTreeOption[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const choices: GroupTreeOption[] = [
    {
      value: TOP_LEVEL_DESTINATION,
      label: t?.("topLevel") ?? "Top Level",
      treeLabel: t?.("topLevel") ?? "Top Level",
      treePath: [],
    },
    ...nodes
      .filter(
        (node) =>
          node.nodeType !== "account" &&
          (showArchived || node.isActive !== false),
      )
      .sort(compareOrganizeNodes)
      .map((node) => {
        const treePath: string[] = [];
        const visited = new Set([node.id]);
        let parent = node.parentId ? byId.get(node.parentId) : undefined;
        while (parent && !visited.has(parent.id)) {
          visited.add(parent.id);
          treePath.unshift(labels?.get(parent.id) ?? parent.name);
          parent = parent.parentId ? byId.get(parent.parentId) : undefined;
        }
        const name = labels?.get(node.id) ?? node.name;
        return {
          value: node.id,
          aliases: nameAliases(node).filter((alias) => alias !== name),
          parentGroupId: node.parentId,
          label: [...treePath, name].join(" / "),
          treePath,
          treeLabel:
            node.isActive === false
              ? (t?.("organize:archivedName", { name }) ?? `${name} (Archived)`)
              : name,
        };
      }),
  ];
  return choices.filter((option) => {
    try {
      planOrganizeMove(nodes, {
        items,
        parentId: option.value === TOP_LEVEL_DESTINATION ? null : option.value,
        placement: "last",
      });
      return true;
    } catch (error) {
      // Show a name conflict in the preview instead of hiding the destination.
      return isClassNameConflict(error);
    }
  });
}
