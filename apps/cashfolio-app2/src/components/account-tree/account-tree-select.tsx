import { createPortal } from "react-dom";
import type { AccountOption } from "@/shared/accounts/account-options";
import { sortAccountHierarchyNodes } from "@/shared/accounts/account-hierarchy-order";
import { useBookNames } from "@/book-names-context";
import { useTranslation } from "react-i18next";
import {
  TreeSelect,
  type TreeNodeData,
  type TreeSelectProps,
} from "@mantine/core";
import { useUncontrolled } from "@mantine/hooks";
import { forwardRef, type ReactNode, useMemo, useRef, useState } from "react";
import {
  ArchiveFooter,
  ArchivedAccountLabel,
  ArchivedBadge,
} from "./archived-account";

export const ACCOUNT_TREE_GROUP_VALUE_PREFIX =
  "__cashfolio_account_tree_group__:";

export type AccountTreeOption = {
  value: string;
  label: string;
  treePath?: string[];
  treeGroups?: AccountOption["treeGroups"];
  sortOrder?: number | null;
  aliases?: string[];
  archived?: AccountOption["archived"];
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

function searchLabel(option: AccountTreeOption) {
  const path = [...(option.treePath ?? []), option.label].join(" / ");
  return [path, ...(option.aliases ?? [])].join("\n");
}

export function getAccountTreeSearchLabel(node: TreeNodeData): string {
  return typeof node.nodeProps?.searchLabel === "string"
    ? node.nodeProps.searchLabel
    : String(node.label);
}

export function filterAccountTreeNode(query: string, node: TreeNodeData) {
  return getAccountTreeSearchLabel(node)
    .toLowerCase()
    .includes(query.trim().toLowerCase());
}

type AccountTreeNode = {
  name: string;
  sortOrder: number | null;
  data: TreeNodeData;
  children?: AccountTreeNode[];
};

function toTreeData(node: AccountTreeNode): TreeNodeData {
  if (node.children) {
    node.data.children = sortAccountHierarchyNodes(node.children).map(
      toTreeData,
    );
  }
  return node.data;
}

export function buildAccountTreeData(
  options: AccountTreeOption[],
  renderGroupLabel?: (label: string, id: string) => ReactNode,
): TreeNodeData[] {
  const roots: AccountTreeNode[] = [];
  const nodeByGroupValue = new Map<string, AccountTreeNode>();

  function getGroupNode(
    path: string[],
    groups?: AccountOption["treeGroups"],
  ): AccountTreeNode {
    const value = createGroupValue(groups?.map((group) => group.id) ?? path);
    const existingNode = nodeByGroupValue.get(value);
    if (existingNode) return existingNode;

    const label = path.at(-1) ?? "";
    const group = groups?.at(-1);
    const node: AccountTreeNode = {
      name: label,
      sortOrder: group?.sortOrder ?? null,
      data: {
        value,
        label:
          group && renderGroupLabel ? renderGroupLabel(label, group.id) : label,
        nodeProps: {
          searchLabel: path.join(" / "),
        },
      },
    };

    nodeByGroupValue.set(value, node);

    const parentPath = path.slice(0, -1);
    if (parentPath.length === 0) {
      roots.push(node);
    } else {
      const parentNode = getGroupNode(parentPath, groups?.slice(0, -1));
      parentNode.children = parentNode.children ?? [];
      parentNode.children.push(node);
    }

    return node;
  }

  for (const option of options) {
    const leafNode: AccountTreeNode = {
      name: option.label,
      sortOrder: option.sortOrder ?? null,
      data: {
        value: option.value,
        label: option.label,
        nodeProps: {
          searchLabel: searchLabel(option),
          ...(option.archived && { archived: true }),
        },
      },
    };

    if (!option.treePath?.length) {
      roots.push(leafNode);
      continue;
    }

    const parentNode = getGroupNode(option.treePath, option.treeGroups);
    parentNode.children = parentNode.children ?? [];
    parentNode.children.push(leafNode);
  }

  // Preserve the order of generated headings and plain lists without sort metadata.
  if (
    !nodeByGroupValue.size &&
    options.some((option) => option.sortOrder !== undefined)
  ) {
    return sortAccountHierarchyNodes(roots).map(toTreeData);
  }
  return roots.map(toTreeData);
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
          treeGroups: [
            ...root.map((id) => ({ id, sortOrder: null })),
            ...path.map(({ id }) => ({
              id,
              sortOrder:
                option.treeGroups?.find((group) => group.id === id)
                  ?.sortOrder ?? null,
            })),
          ],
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
  const [showArchived, setShowArchived] = useState(false);
  const [dropdown, setDropdown] = useState<HTMLDivElement | null>(null);
  const archived = useMemo(
    () => accounts.filter((option) => option.archived),
    [accounts],
  );
  const visible =
    showArchived || !archived.length
      ? accounts
      : accounts.filter((option) => !option.archived || option === selected);
  const text = searchValue ?? query ?? selectedLabel;
  const filterText = text === selectedLabel ? "" : text.trim().toLowerCase();
  const matchCount = filterText
    ? archived.filter((option) =>
        searchLabel(option).toLowerCase().includes(filterText),
      ).length
    : archived.length;
  const toggleArchived = () => setShowArchived((value) => !value);
  // Keep Mantine's built-in expand/collapse controls on group rows.
  const data = buildAccountTreeData(
    missing ? [...visible, { ...missing, label: selectedLabel }] : visible,
    (label, id) =>
      names.groups.get(id)?.isActive === false ? (
        <ArchivedAccountLabel>{label}</ArchivedAccountLabel>
      ) : (
        label
      ),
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
      searchValue={text}
      // Render through the input slot for access to TreeSelect's combobox
      // store, and portal the footer outside its scrolling list.
      inputContainer={(input) => (
        <>
          {props.inputContainer ? props.inputContainer(input) : input}
          {archived.length > 0 &&
            dropdown &&
            createPortal(
              <ArchiveFooter
                checked={showArchived}
                matchCount={matchCount}
                onToggle={toggleArchived}
              />,
              dropdown,
            )}
        </>
      )}
      attributes={
        archived.length
          ? {
              ...props.attributes,
              dropdown: { ...props.attributes?.dropdown, ref: setDropdown },
            }
          : props.attributes
      }
      renderNode={
        props.renderNode ??
        (({ node }) =>
          node.nodeProps?.archived ? (
            <ArchivedAccountLabel>{node.label}</ArchivedAccountLabel>
          ) : null)
      }
      {...(selected?.archived &&
        text === selectedLabel && {
          rightSection: <ArchivedBadge />,
          rightSectionWidth: 92,
        })}
      onKeyDown={(event) => {
        const input = event.currentTarget;
        if (input.hasAttribute("aria-controls")) {
          if (archived.length && event.altKey && event.code === "KeyA") {
            event.preventDefault();
            toggleArchived();
            return;
          }
          // Mantine handles selection next. A hidden highlight or unfinished
          // search must not submit the form with the previous account.
          if (
            event.key === "Enter" &&
            (input.hasAttribute("aria-activedescendant") ||
              input.value !== selected?.label)
          ) {
            event.preventDefault();
            return;
          }
        }
        props.onKeyDown?.(event);
      }}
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
      filter={filterAccountTreeNode}
      onChange={(nextValue) => {
        if (nextValue === null || accountValues.has(nextValue)) {
          setSelectedValue(nextValue);
        }
      }}
    />
  );
});
