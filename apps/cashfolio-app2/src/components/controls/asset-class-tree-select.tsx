import {
  assetClassDisplayNames,
  translatedDefaults,
} from "@/shared/classification/asset-class-names";
import { useTranslation } from "react-i18next";
import { TreeSelect, type TreeSelectProps } from "@mantine/core";
import { useUncontrolled } from "@mantine/hooks";
import { forwardRef, useRef, useState } from "react";
import type { ClassificationNode } from "../../shared/classification/asset-class";
import {
  buildAssetClassTreeData,
  filterAssetClassTreeNode,
} from "./asset-class-tree-data";

export type AssetClassTreeSelectProps = Omit<
  TreeSelectProps,
  "data" | "filter" | "mode" | "onChange" | "value" | "defaultValue"
> & {
  nodes: readonly ClassificationNode[];
  /** All siblings, including any nodes excluded from this picker. */
  allNodes?: readonly ClassificationNode[];
  unclassifiedValue?: string;
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (value: string | null) => void;
};

export const AssetClassTreeSelect = forwardRef<
  HTMLInputElement,
  AssetClassTreeSelectProps
>(function AssetClassTreeSelect(
  {
    nodes,
    allNodes = nodes,
    unclassifiedValue,
    value,
    defaultValue,
    onChange,
    comboboxProps,
    clearButtonProps,
    searchable = true,
    allowDeselect = false,
    nothingFoundMessage,
    searchValue,
    defaultSearchValue,
    onSearchChange,
    ...props
  },
  ref,
) {
  const { t } = useTranslation("common");

  const [selectedValue, setSelectedValue] = useUncontrolled<string | null>({
    value,
    defaultValue,
    finalValue: null,
    onChange,
  });
  const { t: translateClass, i18n } = useTranslation("assetClasses");
  const labels = assetClassDisplayNames(
    allNodes,
    translatedDefaults(translateClass),
    i18n.language,
  );
  const previousNames = useRef(new Map<string, string>());
  for (const node of nodes)
    previousNames.current.set(node.id, labels.get(node.id) ?? node.name);
  const unavailable =
    selectedValue !== null &&
    selectedValue !== unclassifiedValue &&
    !nodes.some((node) => node.id === selectedValue);
  const data = buildAssetClassTreeData(nodes, labels);
  if (unclassifiedValue !== undefined) {
    data.unshift({ value: unclassifiedValue, label: t("unclassified") });
  }
  // Mantine only refreshes the text for a changed ID. Derive it from the
  // current labels unless the user has typed a search of their own.
  const [query, setQuery] = useState(defaultSearchValue);
  const selectedLabel =
    selectedValue === null
      ? ""
      : selectedValue === unclassifiedValue
        ? t("unclassified")
        : unavailable
          ? t("unavailable", {
              name: previousNames.current.get(selectedValue) ?? selectedValue,
            })
          : (labels.get(selectedValue) ?? selectedValue);
  if (unavailable) {
    data.push({
      value: selectedValue,
      label: selectedLabel,
      nodeProps: { disabled: true },
    });
  }

  return (
    <TreeSelect
      ref={ref}
      {...props}
      value={selectedValue}
      data={data}
      searchable={searchable}
      searchValue={searchValue ?? query ?? selectedLabel}
      onSearchChange={(text) => {
        setQuery(text === selectedLabel ? undefined : text);
        onSearchChange?.(text);
      }}
      allowDeselect={allowDeselect}
      comboboxProps={{ withinPortal: true, ...comboboxProps }}
      clearButtonProps={{
        "aria-hidden": false,
        "aria-label": t("clearSelection"),
        tabIndex: 0,
        ...clearButtonProps,
      }}
      nothingFoundMessage={nothingFoundMessage ?? t("nothingFound")}
      filter={filterAssetClassTreeNode}
      error={
        props.error ??
        (unavailable
          ? props.clearable
            ? t("clearMissingClass")
            : t("missingClass")
          : undefined)
      }
      onChange={(next) => {
        if (
          next === null ||
          next === unclassifiedValue ||
          nodes.some((node) => node.id === next)
        ) {
          setSelectedValue(next);
        }
      }}
    />
  );
});
