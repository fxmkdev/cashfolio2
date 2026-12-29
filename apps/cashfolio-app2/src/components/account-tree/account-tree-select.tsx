import { createPortal } from "react-dom";
import type { AccountOption } from "@/shared/accounts/account-options";
import { useBookNames } from "@/book-names-context";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Checkbox,
  Divider,
  Group,
  Text,
  Kbd,
  TreeSelect,
  type TreeNodeData,
  type TreeSelectProps,
} from "@mantine/core";
import { useUncontrolled } from "@mantine/hooks";
import {
  forwardRef,
  type MouseEvent,
  type ReactNode,
  useMemo,
  useRef,
  useState,
} from "react";

export const ACCOUNT_TREE_GROUP_VALUE_PREFIX =
  "__cashfolio_account_tree_group__:";

export type AccountTreeOption = {
  value: string;
  label: string;
  treePath?: string[];
  treeIds?: string[];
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

export function buildAccountTreeData(
  options: AccountTreeOption[],
  renderGroupLabel?: (label: string, id: string) => ReactNode,
): TreeNodeData[] {
  const roots: TreeNodeData[] = [];
  const nodeByGroupValue = new Map<string, TreeNodeData>();

  function getGroupNode(path: string[], ids?: string[]): TreeNodeData {
    const value = createGroupValue(ids ?? path);
    const existingNode = nodeByGroupValue.get(value);
    if (existingNode) return existingNode;

    const label = path.at(-1) ?? "";
    const id = ids?.at(-1);
    const node: TreeNodeData = {
      value,
      label: id && renderGroupLabel ? renderGroupLabel(label, id) : label,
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
        searchLabel: searchLabel(option),
        ...(option.archived && { archived: true }),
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
  const badge = (
    <Badge size="xs" color="gray" variant="light">
      {t("archived")}
    </Badge>
  );
  function archivedLabel(label: ReactNode) {
    return (
      <Group
        component="span"
        gap="xs"
        wrap="nowrap"
        justify="space-between"
        w="100%"
      >
        <Text component="span" size="sm" c="dimmed" truncate>
          {label}
        </Text>
        {badge}
      </Group>
    );
  }
  // Keep Mantine's built-in expand/collapse controls on group rows.
  const data = buildAccountTreeData(
    missing ? [...visible, { ...missing, label: selectedLabel }] : visible,
    (label, id) =>
      names.groups.get(id)?.isActive === false ? archivedLabel(label) : label,
  );
  const accountValues = useMemo(
    () => new Set(accounts.map((account) => account.value)),
    [accounts],
  );

  return (
    <>
      <TreeSelect
        ref={ref}
        {...props}
        data={data}
        value={selectedValue}
        searchValue={text}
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
            node.nodeProps?.archived ? archivedLabel(node.label) : null)
        }
        {...(selected?.archived &&
          text === selectedLabel && {
            rightSection: badge,
            rightSectionWidth: 92,
          })}
        onKeyDown={(event) => {
          if (
            archived.length &&
            event.altKey &&
            event.code === "KeyA" &&
            event.currentTarget.hasAttribute("aria-controls")
          ) {
            event.preventDefault();
            setShowArchived((value) => !value);
            return;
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
      {/* TreeSelect has no footer slot. Keep the toggle outside the scrolling list
        and preserve input focus, including when used as a grid cell editor. */}
      {archived.length > 0 &&
        dropdown &&
        createPortal(
          <div onMouseDown={(event) => event.preventDefault()}>
            <Divider mt={4} />
            <Group px="xs" py="xs" gap="xs" justify="space-between">
              <Checkbox
                size="xs"
                aria-keyshortcuts="Alt+A"
                label={`${t("showArchived")} (${matchCount})`}
                attributes={{
                  label: {
                    onClick: (event: MouseEvent<HTMLLabelElement>) => {
                      // Native label activation focuses the checkbox and closes the picker.
                      event.preventDefault();
                      setShowArchived((value) => !value);
                    },
                  },
                }}
                checked={showArchived}
                onChange={(event) =>
                  setShowArchived(event.currentTarget.checked)
                }
              />
              <Kbd size="xs">Alt+A</Kbd>
            </Group>
          </div>,
          dropdown,
        )}
    </>
  );
});
