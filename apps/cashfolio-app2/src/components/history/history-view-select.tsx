import { useBookNames } from "@/book-names-context";
import { useReportLabels } from "@/hooks/use-report-labels";
import { useTranslation } from "react-i18next";
import {
  getHistoryMetricLabel,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import { TreeSelect } from "@mantine/core";
import { useMemo, useState } from "react";
import type { PeriodHistoryResponse } from "@/server/period-history";
import {
  isHistoryScopedMetric,
  type HistoryViewSelection,
} from "@/shared/reporting/history-scope";
import {
  buildHistoryViewTreeData,
  getHistoryScopeTreeSearchLabel,
  getHistoryViewTreeSelection,
  getHistoryViewTreeValue,
  isHistoryGroupingBranch,
} from "./scope-tree";

type HistoryViewSelectProps = {
  label?: string;
  hideLabel?: boolean;
  inDialog?: boolean;
  disabled?: boolean;
  selectedMetric: HistoryMetric;
  scopeSelection: Partial<PeriodHistoryResponse["scopeSelection"]>;
  scopeOptions: PeriodHistoryResponse["scopeOptions"];
  onViewChange: (selection: HistoryViewSelection) => void;
};

export function HistoryViewSelect({
  label,
  hideLabel,
  inDialog,
  disabled = false,
  selectedMetric,
  scopeSelection,
  scopeOptions,
  onViewChange,
}: HistoryViewSelectProps) {
  const { t } = useTranslation("reports");

  const { searchAliases } = useReportLabels();
  const { hierarchyOrder } = useBookNames();
  const [opened, setOpened] = useState(false);
  const [query, setQuery] = useState<string>();
  const [expandedValues, setExpandedValues] = useState<string[]>([]);
  const scope = isHistoryScopedMetric(selectedMetric)
    ? (scopeSelection[selectedMetric] ?? "total")
    : "total";
  const selectedValue = getHistoryViewTreeValue({
    metric: selectedMetric,
    scope,
  });
  // Mantine updates the input on value changes only. A renamed class or
  // language switch can change its label while keeping the same scope ID.
  const option =
    isHistoryScopedMetric(selectedMetric) && scope !== "total"
      ? scopeOptions[selectedMetric].find((item) => item.value === scope)
      : undefined;
  const selectedLabel =
    scope === "total"
      ? getHistoryMetricLabel(selectedMetric, t)
      : (option?.treeLabel ?? option?.label ?? "");
  const treeData = useMemo(
    () => buildHistoryViewTreeData(scopeOptions, t, hierarchyOrder),
    [t, scopeOptions, hierarchyOrder],
  );

  return (
    <TreeSelect
      label={hideLabel ? undefined : (label ?? t("reports:view"))}
      aria-label={hideLabel ? (label ?? t("reports:view")) : undefined}
      disabled={disabled}
      data={treeData}
      value={selectedValue}
      searchable
      openOnFocus={!inDialog}
      searchValue={query ?? selectedLabel}
      onSearchChange={(text) =>
        setQuery(text === selectedLabel ? undefined : text)
      }
      allowDeselect={false}
      expandOnClick={false}
      dropdownOpened={opened}
      onKeyDown={(event) => {
        if (inDialog && opened && event.key === "Escape")
          event.stopPropagation();
      }}
      onDropdownOpen={() => setOpened(true)}
      onDropdownClose={() => setOpened(false)}
      expandedValues={expandedValues}
      onExpandedChange={setExpandedValues}
      comboboxProps={{
        withinPortal: false,
        onOptionSubmit: (nextValue: string) => {
          if (isHistoryGroupingBranch(nextValue)) {
            setExpandedValues((previous) =>
              previous.includes(nextValue)
                ? previous.filter((value) => value !== nextValue)
                : [...previous, nextValue],
            );
            return;
          }
          const selection = getHistoryViewTreeSelection(
            nextValue,
            scopeOptions,
          );
          if (selection) {
            if (nextValue !== selectedValue) onViewChange(selection);
            setQuery(undefined);
            setOpened(false);
          }
        },
      }}
      nothingFoundMessage={t("reports:nothingFound")}
      filter={(query, node) => {
        const scope = node.value.slice(node.value.indexOf(":") + 1);
        const term = query.trim().toLowerCase();
        return [
          getHistoryScopeTreeSearchLabel(node),
          ...searchAliases(scope),
        ].some((text) => text.toLowerCase().includes(term));
      }}
    />
  );
}
