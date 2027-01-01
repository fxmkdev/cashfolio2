import { useDisplay, displayColumn, type ReportDisplay } from "../-display";
import type { BreakdownFlow } from "@/shared/reporting/period-display";
import { useHistoryColumn } from "./-history-column";
import type { BreakdownComparison } from "./-use-breakdown-comparisons";
import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import { useReportLabels } from "@/hooks/use-report-labels";
import type { CategoryAverages } from "./-use-breakdown-averages";
import { getReportRowLabel, ReportNameCell } from "./-account-label";
import {
  DataGrid,
  unsortableColumnDefaults,
} from "@/components/grid/data-grid";
import { useExpandedGroups } from "@/hooks/use-expanded-groups";
import type { BreakdownHierarchyNode } from "./-breakdown-drill";
import { parseBreakdownAccountId } from "./-breakdown-drill";
import {
  BREAKDOWN_TOTAL_FOOTER_ROW_ID,
  type BreakdownGridRow,
  type BreakdownTotalFooterRow,
  type UnvaluedRow,
  flattenBreakdownHierarchyRows,
  isBreakdownTotalFooterRow,
  sumTopLevelBreakdownHierarchyAmount,
} from "./-breakdown-table-rows";

import { useBreakdownColumns } from "./-breakdown-columns";
type BreakdownTableProps = {
  metric: BreakdownFlow | "assets" | "liabilities";
  comparison?: BreakdownComparison;
  averages?: CategoryAverages;
  averageLabel?: string;
  averageTooltip?: string;
  totalAmount?: number;
  unvaluedRows?: UnvaluedRow[];
  hierarchy: BreakdownHierarchyNode[];
  valueHeaderName: string;
  displayDecimals?: number;
  onAccountDoubleClick?: (accountId: string, period?: string) => void;
  expandedGroupsStorageKey?: string;
};

export function BreakdownTable({
  metric: historyMetric,
  averages,
  averageLabel,
  comparison,
  averageTooltip,
  totalAmount,
  unvaluedRows,
  hierarchy,
  valueHeaderName,
  displayDecimals = 2,
  onAccountDoubleClick,
  expandedGroupsStorageKey,
}: BreakdownTableProps) {
  const { t } = useTranslation("reports");
  const { labelFor } = useReportLabels();

  const display = useDisplay();
  const historyColumns = useHistoryColumn<BreakdownGridRow>(historyMetric);
  const metric =
    historyMetric === "assets" || historyMetric === "liabilities"
      ? undefined
      : historyMetric;
  const issues = metric && display?.overview.flowValuation?.[metric];
  const baseline = comparison?.values;
  const comparing = !!comparison;
  const rowData = useMemo(() => {
    const rows = flattenBreakdownHierarchyRows(
      hierarchy,
      averages,
      labelFor,
      unvaluedRows,
      baseline,
    );
    // The Change column reads the unscaled row values directly.
    if (issues)
      for (const row of rows) {
        if (issues[row.id] === "unavailable") row.value = null;
        if (issues[row.id] === "partial") row.partial = true;
      }
    return rows;
  }, [hierarchy, averages, labelFor, unvaluedRows, baseline, issues]);
  const pinnedBottomRowData = useMemo<BreakdownTotalFooterRow[]>(
    () => [
      {
        id: BREAKDOWN_TOTAL_FOOTER_ROW_ID,
        rowType: "breakdownTotalFooter",
        name: t("reports:total"),
        value:
          issues?.total === "unavailable" ||
          (comparing && unvaluedRows?.length && !hierarchy.length)
            ? null
            : (totalAmount ?? sumTopLevelBreakdownHierarchyAmount(hierarchy)),
        partial: issues?.total === "partial",
        baseline: baseline?.total,
        average: averages?.total,
      },
    ],
    [
      t,
      hierarchy,
      totalAmount,
      averages,
      baseline,
      unvaluedRows,
      comparing,
      issues,
    ],
  );
  const { isGroupOpenByDefault, onRowGroupOpened } = useExpandedGroups(
    expandedGroupsStorageKey ?? "",
  );

  const columns = useBreakdownColumns({
    displayDecimals,
    valueHeaderName,
    averageLabel,
    comparison,
    averageTooltip,
  });
  const columnDefs = useMemo(() => {
    if (!display || !metric) return [...columns, ...historyColumns];
    const figures = new Map<string, ReturnType<typeof display.flow>>();
    function visit(rows: ReturnType<ReportDisplay["table"]>) {
      for (const row of rows) {
        figures.set(row.id, row.display);
        visit(row.children);
      }
    }
    visit(display.table(metric, { hierarchy }));
    return [
      {
        ...columns[0],
        ...displayColumn<BreakdownGridRow>(display, (row) =>
          isBreakdownTotalFooterRow(row)
            ? display.flow(metric)
            : (figures.get(row.id) ??
              display.amount(
                row.value ?? 0,
                row.value === null ? "unavailable" : undefined,
              )),
        ),
      },
      ...columns.slice(1),
      ...historyColumns,
    ];
  }, [display, metric, hierarchy, columns, historyColumns]);
  return (
    <DataGrid
      containerStyle={{ height: 440 }}
      rowData={rowData}
      rowHeight={comparison ? 50 : undefined}
      columnDefs={columnDefs}
      defaultColDef={unsortableColumnDefaults}
      autoGroupColumnDef={{
        headerName: t("reports:name"),
        field: "name",
        initialFlex: 2,
        minWidth: comparison ? 160 : 200,
        filter: "agTextColumnFilter",
        wrapText: true,
        autoHeight: true,
        valueGetter: ({ data }: { data: BreakdownGridRow | undefined }) =>
          getReportRowLabel(data),
        tooltip: ({ data }) => getReportRowLabel(data),
        cellRendererParams: {
          suppressCount: true,
          innerRenderer: ReportNameCell,
        },
      }}
      treeData={true}
      treeDataParentIdField="parentId"
      pinnedBottomRowData={pinnedBottomRowData}
      getRowId={({ data }) => {
        if (!data) {
          throw new Error(
            "BreakdownTable row is missing data. Row IDs must be stable and non-empty.",
          );
        }

        return data.id;
      }}
      isGroupOpenByDefault={
        expandedGroupsStorageKey ? isGroupOpenByDefault : undefined
      }
      onRowGroupOpened={expandedGroupsStorageKey ? onRowGroupOpened : undefined}
      onCellDoubleClicked={(event) => {
        if (
          !onAccountDoubleClick ||
          !event.data ||
          event.column.getColId() === "history"
        ) {
          return;
        }

        if (
          isBreakdownTotalFooterRow(event.data) ||
          event.data.kind !== "account"
        ) {
          return;
        }

        const accountId = parseBreakdownAccountId(event.data.id);
        if (!accountId) {
          return;
        }

        if (event.column.getColId() === "baseline") {
          if (comparison?.ledgerPeriod && event.data.baseline !== undefined)
            onAccountDoubleClick(accountId, comparison.ledgerPeriod);
          return;
        }
        onAccountDoubleClick(accountId);
      }}
    />
  );
}
