import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { useAssetClasses } from "@/classification-context";
import type { ClassificationNode } from "@/shared/classification/asset-class";
import {
  assetClassDisplayNames,
  translatedDefaults,
} from "@/shared/classification/asset-class-names";

// Resolve siblings before the grid hides empty classes. Only display rows use these names.
export function displayClasses(
  nodes: readonly ClassificationNode[],
  t: TFunction<"common">,
  language = "en",
) {
  const labels = assetClassDisplayNames(nodes, translatedDefaults(t), language);
  return nodes.map((node) => ({
    ...node,
    name: labels.get(node.id) ?? node.name,
  }));
}
export function useDisplayClasses() {
  const nodes = useAssetClasses();
  const { t, i18n } = useTranslation("common");
  return useMemo(
    () => displayClasses(nodes, t, i18n.language),
    [nodes, t, i18n.language],
  );
}
