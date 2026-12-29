import { createPortal } from "react-dom";
import type { AccountOption } from "@/shared/accounts/account-options";
import type { BookNames } from "@/shared/accounts/book-names";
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

export function localizeAccountTreeOption(
  option: AccountTreeOption,
  names: BookNames,
): AccountTreeOption {
  const account = names.accounts.get(option.value);
  if (!account) return option;
  const path = names.accountPath(option.value);
  const root = option.treePath?.slice(0, 1) ?? [];
  const orderById = new Map(
    option.treeGroups?.map((group) => [group.id, group.sortOrder]),
  );
  return {
    ...option,
    label: names.account(option.value, option.label),
    aliases: names.aliases([...path, account]),
    treePath: [...root, ...names.pathLabels(path)],
    treeGroups: [...root, ...path.map((item) => item.id)].map((id) => ({
      id,
      sortOrder: orderById.get(id) ?? null,
    })),
  };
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

type RenderGroupLabel = (label: string, id: string) => ReactNode;

function createGroupResolver(
  roots: AccountTreeNode[],
  renderGroupLabel?: RenderGroupLabel,
) {
  const childrenByValue = new Map<string, AccountTreeNode[]>();
  return ({ treePath = [], treeGroups }: AccountTreeOption) => {
    let siblings = roots;
    let value = ACCOUNT_TREE_GROUP_VALUE_PREFIX;
    for (const [index, label] of treePath.entries()) {
      const group = treeGroups?.[index];
      value += (index ? "/" : "") + encodeURIComponent(group?.id ?? label);
      let children = childrenByValue.get(value);
      if (!children) {
        children = [];
        childrenByValue.set(value, children);
        siblings.push({
          name: label,
          sortOrder: group?.sortOrder ?? null,
          children,
          data: {
            value,
            label:
              group && renderGroupLabel
                ? renderGroupLabel(label, group.id)
                : label,
            nodeProps: {
              searchLabel: treePath.slice(0, index + 1).join(" / "),
            },
          },
        });
      }
      siblings = children;
    }
    return siblings;
  };
}

export function buildAccountTreeData(
  options: AccountTreeOption[],
  renderGroupLabel?: RenderGroupLabel,
): TreeNodeData[] {
  const roots: AccountTreeNode[] = [];
  const resolveSiblings = createGroupResolver(roots, renderGroupLabel);
  for (const option of options) {
    resolveSiblings(option).push({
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
    });
  }

  // Preserve the order of generated headings and plain lists without sort metadata.
  const sortRoots =
    roots.every((node) => !node.children) &&
    options.some((option) => option.sortOrder !== undefined);
  return (sortRoots ? sortAccountHierarchyNodes(roots) : roots).map(toTreeData);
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
    () => source.map((option) => localizeAccountTreeOption(option, names)),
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
  const missingValue = selectedValue && !selected ? selectedValue : undefined;
  const previous = missingValue
    ? previousOptions.current.get(missingValue)
    : undefined;
  // Mantine only synchronizes search text on ID changes. Refreshing a book
  // can change the label of the same ID while a draft remains open.
  const selectedLabel = missingValue
    ? t("unavailable", { name: previous?.label ?? missingValue })
    : (selected?.label ?? "");
  const [query, setQuery] = useState(defaultSearchValue);
  const [showArchived, setShowArchived] = useState(false);
  const [dropdown, setDropdown] = useState<HTMLDivElement | null>(null);
  const archived = useMemo(
    () => accounts.filter((option) => option.archived),
    [accounts],
  );
  const data = useMemo(() => {
    const visible =
      showArchived || !archived.length
        ? accounts
        : accounts.filter((option) => !option.archived || option === selected);
    return buildAccountTreeData(
      missingValue
        ? [
            ...visible,
            { ...previous, value: missingValue, label: selectedLabel },
          ]
        : visible,
      (label, id) =>
        names.groups.get(id)?.isActive === false ? (
          <ArchivedAccountLabel>{label}</ArchivedAccountLabel>
        ) : (
          label
        ),
    );
  }, [
    accounts,
    archived.length,
    missingValue,
    previous,
    names,
    selected,
    selectedLabel,
    showArchived,
  ]);
  const text = searchValue ?? query ?? selectedLabel;
  const filterText = text === selectedLabel ? "" : text.trim().toLowerCase();
  const matchCount = filterText
    ? archived.filter((option) =>
        searchLabel(option).toLowerCase().includes(filterText),
      ).length
    : archived.length;
  const toggleArchived = () => setShowArchived((value) => !value);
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
      error={props.error ?? (missingValue ? t("missingAccount") : undefined)}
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
