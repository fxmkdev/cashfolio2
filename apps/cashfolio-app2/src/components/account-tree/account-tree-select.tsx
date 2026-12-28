import { useBookNames } from "@/book-names-context";
import { useTranslation } from "react-i18next";
import {
  TreeSelect,
  type TreeNodeData,
  type TreeSelectProps,
} from "@mantine/core";
import { useUncontrolled } from "@mantine/hooks";
import { forwardRef, useMemo, useRef, useState } from "react";

export const ACCOUNT_TREE_GROUP_VALUE_PREFIX =
  "__cashfolio_account_tree_group__:";

export type AccountTreeOption = {
  value: string;
  label: string;
  treePath?: string[];
  treeIds?: string[];
  aliases?: string[];
};

export type AccountTreeSelectProps = Omit<
  TreeSelectProps,
  "data" | "filter" | "mode" | "onChange"
> & {
  accounts: AccountTreeOption[];
  onChange: (value: string | null) => void;
};

function encodeGroupPath(path: string[]): string {
  return path.map((segment) => encodeURIComponent(segment)).join("/");
}

function createGroupValue(path: string[]): string {
  return `${ACCOUNT_TREE_GROUP_VALUE_PREFIX}${encodeGroupPath(path)}`;
}

function createSearchLabel(option: AccountTreeOption): string {
  if (option.treePath?.length) {
    return [...option.treePath, option.label].join(" / ");
  }

  return option.label;
}

export function getAccountTreeSearchLabel(node: TreeNodeData): string {
  return typeof node.nodeProps?.searchLabel === "string"
    ? node.nodeProps.searchLabel
    : String(node.label);
}

export function buildAccountTreeData(
  options: AccountTreeOption[],
): TreeNodeData[] {
  const roots: TreeNodeData[] = [];
  const nodeByGroupValue = new Map<string, TreeNodeData>();

  function getGroupNode(path: string[], ids?: string[]): TreeNodeData {
    const value = createGroupValue(ids ?? path);
    const existingNode = nodeByGroupValue.get(value);
    if (existingNode) return existingNode;

    const node: TreeNodeData = {
      value,
      label: path.at(-1) ?? "",
      nodeProps: {
        searchLabel: path.join(" / "),
      },
    };

    nodeByGroupValue.set(value, node);

    const parentPath = path.slice(0, -1);
    if (parentPath.length === 0) {
      roots.push(node);
    } else {
      const parentNode = getGroupNode(parentPath, ids?.slice(0, -1));
      parentNode.children = parentNode.children ?? [];
      parentNode.children.push(node);
    }

    return node;
  }

  for (const option of options) {
    const leafNode: TreeNodeData = {
      value: option.value,
      label: option.label,
      nodeProps: {
        searchLabel: [
          createSearchLabel(option),
          ...(option.aliases ?? []),
        ].join("\n"),
      },
    };

    if (!option.treePath?.length) {
      roots.push(leafNode);
      continue;
    }

    const parentNode = getGroupNode(option.treePath, option.treeIds);
    parentNode.children = parentNode.children ?? [];
    parentNode.children.push(leafNode);
  }

  return roots;
}

export function isAccountTreeSelectableValue(
  value: string | null,
  options: AccountTreeOption[],
): boolean {
  return value === null || options.some((option) => option.value === value);
}

export const AccountTreeSelect = forwardRef<
  HTMLInputElement,
  AccountTreeSelectProps
>(function AccountTreeSelect(
  {
    accounts: source,
    comboboxProps,
    nothingFoundMessage,
    searchable = true,
    allowDeselect = false,
    expandOnClick = true,
    value,
    defaultValue,
    searchValue,
    defaultSearchValue,
    onSearchChange,
    onChange,
    ...props
  },
  ref,
) {
  const { t } = useTranslation("common");

  const names = useBookNames();
  const accounts = useMemo(
    () =>
      source.map((option) => {
        const account = names.accounts.get(option.value);
        if (!account) return option;
        const path = names.accountPath(option.value);
        const root = option.treePath?.slice(0, 1) ?? [];
        return {
          ...option,
          label: names.account(option.value, option.label),
          aliases: names.aliases([...path, account]),
          treePath: [...root, ...names.pathLabels(path)],
          treeIds: [...root, ...path.map((item) => item.id)],
        };
      }),
    [names, source],
  );
  const previousOptions = useRef(new Map<string, AccountTreeOption>());
  for (const account of accounts)
    previousOptions.current.set(account.value, account);
  const [selectedValue, setSelectedValue] = useUncontrolled<string | null>({
    value: typeof value === "string" || value === null ? value : undefined,
    defaultValue: typeof defaultValue === "string" ? defaultValue : null,
    finalValue: null,
    onChange,
  });
  const selected = accounts.find((account) => account.value === selectedValue);
  const missing =
    selectedValue && !selected
      ? (previousOptions.current.get(selectedValue) ?? {
          value: selectedValue,
          label: selectedValue,
        })
      : undefined;
  // Mantine only synchronizes search text on ID changes. Refreshing a book
  // can change the label of the same ID while a draft remains open.
  const selectedLabel = missing
    ? t("unavailable", { name: missing.label })
    : (selected?.label ?? "");
  const [query, setQuery] = useState(defaultSearchValue);
  const data = buildAccountTreeData(
    missing ? [...accounts, { ...missing, label: selectedLabel }] : accounts,
  );
  const accountValues = useMemo(
    () => new Set(accounts.map((account) => account.value)),
    [accounts],
  );

  return (
    <TreeSelect
      ref={ref}
      {...props}
      data={data}
      value={selectedValue}
      searchValue={searchValue ?? query ?? selectedLabel}
      onSearchChange={(text) => {
        setQuery(text === selectedLabel ? undefined : text);
        onSearchChange?.(text);
      }}
      error={props.error ?? (missing ? t("missingAccount") : undefined)}
      searchable={searchable}
      allowDeselect={allowDeselect}
      expandOnClick={expandOnClick}
      comboboxProps={{ withinPortal: true, ...comboboxProps }}
      nothingFoundMessage={nothingFoundMessage ?? t("nothingFound")}
      filter={(query, node) =>
        getAccountTreeSearchLabel(node)
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      }
      onChange={(nextValue) => {
        if (nextValue === null || accountValues.has(nextValue)) {
          setSelectedValue(nextValue);
        }
      }}
    />
  );
});
