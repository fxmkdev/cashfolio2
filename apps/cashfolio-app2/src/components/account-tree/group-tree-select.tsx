import { useBookNames } from "@/book-names-context";
import { useTranslation } from "react-i18next";
import {
  TreeSelect,
  type TreeNodeData,
  type TreeSelectProps,
} from "@mantine/core";
import { useUncontrolled } from "@mantine/hooks";
import { forwardRef, useRef, useState } from "react";

export type GroupTreeOption = {
  value: string;
  label: string;
  parentGroupId?: string | null;
  isCashAccount?: boolean;
  treePath?: string[];
  treeLabel?: string;
  aliases?: string[];
};

export type GroupTreeSelectProps = Omit<
  TreeSelectProps,
  "data" | "filter" | "mode" | "onChange"
> & {
  groups: GroupTreeOption[];
  onChange: (value: string | null) => void;
};

function splitPath(label: string): string[] {
  return label
    .split(" / ")
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function createPath(option: GroupTreeOption): string[] {
  if (option.treeLabel) {
    return [...(option.treePath ?? []), option.treeLabel];
  }

  if (option.treePath?.length) {
    return [...option.treePath, option.treeLabel ?? option.label];
  }

  const labelPath = splitPath(option.label);
  return labelPath.length > 0 ? labelPath : [option.label];
}

function treeLabel(option: GroupTreeOption, path = createPath(option)): string {
  return option.treeLabel ?? path.at(-1) ?? option.label;
}

export function getGroupTreeSearchLabel(node: TreeNodeData): string {
  return typeof node.nodeProps?.searchLabel === "string"
    ? node.nodeProps.searchLabel
    : String(node.label);
}

export function buildGroupTreeData(options: GroupTreeOption[]): TreeNodeData[] {
  const roots: TreeNodeData[] = [];
  const nodeByValue = new Map<string, TreeNodeData>();
  const valueByPath = new Map<string, string>();

  for (const option of options) {
    const path = createPath(option);
    nodeByValue.set(option.value, {
      value: option.value,
      label: treeLabel(option, path),
      nodeProps: {
        searchLabel: [path.join(" / "), ...(option.aliases ?? [])].join("\n"),
      },
    });
    valueByPath.set(path.join("\0"), option.value);
  }

  for (const option of options) {
    const node = nodeByValue.get(option.value);
    if (!node) continue;

    const path = createPath(option);
    const parentValue =
      option.parentGroupId && nodeByValue.has(option.parentGroupId)
        ? option.parentGroupId
        : valueByPath.get(path.slice(0, -1).join("\0"));
    const parentNode =
      parentValue && parentValue !== option.value
        ? nodeByValue.get(parentValue)
        : undefined;

    if (parentNode) {
      parentNode.children = parentNode.children ?? [];
      parentNode.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

export const GroupTreeSelect = forwardRef<
  HTMLInputElement,
  GroupTreeSelectProps
>(function GroupTreeSelect(
  {
    groups: source,
    comboboxProps,
    placeholder,
    nothingFoundMessage,
    searchable = true,
    allowDeselect = false,
    value,
    defaultValue,
    onChange,
    searchValue,
    defaultSearchValue,
    onSearchChange,
    ...props
  },
  ref,
) {
  const { t } = useTranslation("common");

  const names = useBookNames();
  const groups = source.map((option) => {
    if (!names.groups.has(option.value) || option.aliases) return option;
    const path = names.ancestors(option.value);
    const labels = names.pathLabels(path);
    return {
      ...option,
      treeLabel: labels.at(-1),
      treePath: labels.slice(0, -1),
      label: labels.join(" / "),
      aliases: names.aliases(path),
    };
  });
  const previousGroups = useRef(new Map<string, GroupTreeOption>());
  for (const group of groups) previousGroups.current.set(group.value, group);
  const [selectedValue, setSelectedValue] = useUncontrolled<string | null>({
    value,
    defaultValue,
    finalValue: null,
    onChange,
  });
  const selected = groups.find((group) => group.value === selectedValue);
  const unavailable = !!selectedValue && !selected;
  const data = buildGroupTreeData(groups);
  let selectedLabel = selected ? treeLabel(selected) : "";
  if (unavailable) {
    selectedLabel = t("unavailable", {
      name: previousGroups.current.get(selectedValue)?.label ?? selectedValue,
    });
    data.push({
      value: selectedValue,
      label: selectedLabel,
      nodeProps: { disabled: true },
    });
  }

  // A refresh can rename or remove the selected group without changing its ID.
  // Only a user-entered query should override the current display label.
  const [query, setQuery] = useState(defaultSearchValue);
  return (
    <TreeSelect
      ref={ref}
      {...props}
      placeholder={placeholder ?? t("topLevel")}
      data={data}
      value={selectedValue}
      searchValue={searchValue ?? query ?? selectedLabel}
      onSearchChange={(text) => {
        setQuery(text === selectedLabel ? undefined : text);
        onSearchChange?.(text);
      }}
      error={props.error ?? (unavailable ? t("missingGroup") : undefined)}
      searchable={searchable}
      allowDeselect={allowDeselect}
      comboboxProps={{ withinPortal: true, ...comboboxProps }}
      nothingFoundMessage={nothingFoundMessage ?? t("nothingFound")}
      filter={(query, node) =>
        getGroupTreeSearchLabel(node)
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      }
      onChange={(value) => {
        if (value === null || groups.some((group) => group.value === value))
          setSelectedValue(value);
      }}
    />
  );
});
