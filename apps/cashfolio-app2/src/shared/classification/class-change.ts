import type { NameTranslations } from "../name-translations";
import { classIssue } from "./classification-errors";
import { defaultAssetClassNodes, type ClassificationNode } from "./asset-class";

export type ClassChange =
  | {
      id?: string;
      nameAction: "rename";
      name: string;
      nameTranslations?: NameTranslations;
      parentId: string | null;
    }
  | { id: string; nameAction: "keep"; parentId: string | null }
  | { id: string; nameAction: "restore"; parentId?: string | null };

export function resolveClassChange(
  current: ClassificationNode | undefined,
  data:
    | ClassChange
    | {
        id?: string;
        nameAction?: undefined;
        name: string;
        nameTranslations?: NameTranslations;
        parentId: string | null;
      },
) {
  // Older editors always send the stored name, even for a parent-only edit.
  if (
    data.nameAction === "rename" ||
    (data.nameAction === undefined && data.name !== current?.name)
  ) {
    return {
      name: data.name,
      nameTranslations: data.nameTranslations ?? current?.nameTranslations,
      usesDefaultName: false,
      parentId: data.parentId,
    };
  }
  if (!current) throw classIssue("assetClassMissing");
  if (data.nameAction === "restore") {
    const original = defaultAssetClassNodes.find(
      (node) => node.id === current.id,
    );
    if (!original) throw classIssue("assetClassNoDefault");
    return {
      name: original.name,
      nameTranslations: {},
      usesDefaultName: true,
      parentId: data.parentId === undefined ? current.parentId : data.parentId,
    };
  }
  return {
    name: current.name,
    nameTranslations: current.nameTranslations,
    usesDefaultName: current.usesDefaultName,
    parentId: data.parentId,
  };
}
