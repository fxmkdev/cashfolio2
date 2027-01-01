import { getTreeExpandedState, useCombobox } from "@mantine/core";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  filterLedgerAccounts,
  type LedgerAccountSwitcherData,
} from "./account-switcher-data";
import { handleAccountSwitcherKeyDown } from "./account-switcher-keyboard";
import { getLedgerAccountSwitcherOptions } from "./account-switcher-options";

export type LedgerAccountSwitcherProps = {
  account: { id: string; name: string };
  tree: LedgerAccountSwitcherData;
  onSelectAccount: (accountId: string) => void;
};

export function useAccountSwitcher({
  account,
  tree,
  onSelectAccount,
}: LedgerAccountSwitcherProps) {
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const hasArchived = tree.archivedAccountIds.size > 0;
  const [expandedState, setExpandedState] = useState<Record<string, boolean>>(
    {},
  );
  const [highlightedValue, setHighlightedValue] = useState<string | null>(null);
  const [activeOptionId, setActiveOptionId] = useState<string>();
  const optionsRef = useRef<HTMLDivElement>(null);
  const optionsId = useId();
  const { data, archivedMatchCount } = useMemo(
    () => filterLedgerAccounts(tree, query, showArchived),
    [tree, query, showArchived],
  );
  const options = useMemo(
    () => getLedgerAccountSwitcherOptions(data, expandedState),
    [data, expandedState],
  );
  const combobox = useCombobox({
    onDropdownOpen: () => {
      setShowArchived(tree.archivedAccountIds.has(account.id));
      changeSearch("");
    },
    onDropdownClose: () => {
      setHighlightedValue(null);
      combobox.resetSelectedOption();
    },
  });
  const { selectOption, resetSelectedOption } = combobox;

  // Preserve the highlighted value when expanding a branch changes row indexes.
  useEffect(() => {
    const index = options.findIndex(
      ({ node }) => node.value === highlightedValue,
    );
    if (index < 0) {
      resetSelectedOption();
      setActiveOptionId(undefined);
      if (highlightedValue !== null) setHighlightedValue(null);
      return;
    }
    selectOption(index);
    setActiveOptionId(
      optionsRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[
        index
      ]?.id,
    );
  }, [options, highlightedValue, selectOption, resetSelectedOption]);

  function changeSearch(nextQuery: string) {
    setQuery(nextQuery);
    setHighlightedValue(null);
    combobox.resetSelectedOption();
    // Track hidden branches too so toggling preserves expansion during search.
    setExpandedState(
      getTreeExpandedState(
        tree.data,
        nextQuery.trim()
          ? "*"
          : (tree.ancestorsByAccountId.get(account.id) ?? []),
      ),
    );
  }

  function toggleArchived() {
    setShowArchived((previous) => !previous);
  }

  function toggleExpanded(value: string) {
    setExpandedState((previous) => ({
      ...previous,
      [value]: !previous[value],
    }));
  }

  function activate(value: string) {
    if (tree.accountIds.has(value)) {
      combobox.closeDropdown();
      if (value !== account.id) onSelectAccount(value);
    } else if (
      options.some(
        (option) => option.node.value === value && option.hasChildren,
      )
    ) {
      toggleExpanded(value);
    }
  }

  function revealOpeningAccount() {
    const index = options.findIndex(({ node }) => node.value === account.id);
    const rows =
      optionsRef.current?.querySelectorAll<HTMLElement>('[role="option"]');
    rows?.[index]?.scrollIntoView({ block: "nearest" });
  }

  return {
    query,
    hasArchived,
    showArchived,
    archivedMatchCount,
    toggleArchived,
    combobox,
    options,
    optionsId,
    optionsRef,
    activeOptionId,
    changeSearch,
    toggleExpanded,
    activate,
    revealOpeningAccount,
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) =>
      handleAccountSwitcherKeyDown(event, {
        accountId: account.id,
        accountIds: tree.accountIds,
        toggleArchived: hasArchived ? toggleArchived : undefined,
        query,
        options,
        highlightedValue,
        setHighlightedValue,
        combobox,
        activate,
        toggleExpanded,
      }),
  };
}
