import type { MissingClass } from "@/shared/classification/asset-class-defaults";
import { defaultAssetClassNodes } from "@/shared/classification/asset-class";

export type ReviewOption = MissingClass & {
  required: string[];
  depth: number;
};

/** Each existing parent starts a separate group at its current path.
 * Only missing ancestors are dependencies, even when a built-in has moved. */
export function reviewGroups(
  missing: MissingClass[],
  catalog = defaultAssetClassNodes,
) {
  const byId = new Map(missing.map((item) => [item.node.id, item]));
  const children = Map.groupBy(missing, (item) => item.node.parentId);
  const groups: { id: string; options: ReviewOption[] }[] = [];
  for (const { id, parentId } of catalog) {
    const root = byId.get(id);
    if (root ? parentId !== null : !children.has(id)) continue;
    const options: ReviewOption[] = [];
    function append(item: MissingClass, required: string[], depth: number) {
      options.push({ ...item, required, depth });
      for (const child of children.get(item.node.id) ?? [])
        append(child, [...required, item.node.id], depth + 1);
    }
    if (root) append(root, [], 0);
    else for (const child of children.get(id) ?? []) append(child, [], 1);
    groups.push({ id, options });
  }
  return groups;
}

export function toggleDefault(
  selected: string[],
  options: ReviewOption[],
  option: ReviewOption,
  checked: boolean,
) {
  const next = new Set(selected);
  const { id } = option.node;
  if (checked) {
    for (const parent of option.required) next.add(parent);
    next.add(id);
  } else {
    next.delete(id);
    for (const child of options)
      if (child.required.includes(id)) next.delete(child.node.id);
  }
  return next;
}
