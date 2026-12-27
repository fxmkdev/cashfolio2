import { useTranslation } from "react-i18next";
import type { ColDef } from "ag-grid-enterprise";
import { useMemo } from "react";
import { getReportRowLabel, ReportNameCell } from "./-account-label";
import { FORMATTED_NUMERIC_COLUMN } from "@/components/grid/column-types";
import { DataGrid } from "@/components/grid/data-grid";
import { useExpandedGroups } from "@/hooks/use-expanded-groups";
import type { BreakdownHierarchyNode } from "./-breakdown-drill";
import { parseBreakdownAccountId } from "./-breakdown-drill";
import {
  BREAKDOWN_TOTAL_FOOTER_ROW_ID,
  type BreakdownGridRow,
  type BreakdownTotalFooterRow,
  flattenBreakdownHierarchyRows,
  isBreakdownTotalFooterRow,
  sumTopLevelBreakdownHierarchyAmount,
} from "./-breakdown-table-rows";

type BreakdownTableProps = {
  totalAmount?: number;
  hierarchy: BreakdownHierarchyNode[];
  valueHeaderName: string;
  displayDecimals?: number;
  onAccountDoubleClick?: (accountId: string) => void;
  expandedGroupsStorageKey?: string;
};

export function BreakdownTable({
  totalAmount,
  hierarchy,
  valueHeaderName,
  displayDecimals = 2,
  onAccountDoubleClick,
  expandedGroupsStorageKey,
}: BreakdownTableProps) {
  const { t } = useTranslation("reports");

  const rowData = useMemo(
    () => flattenBreakdownHierarchyRows(hierarchy),
    [hierarchy],
  );
  const pinnedBottomRowData = useMemo<BreakdownTotalFooterRow[]>(
    () => [
      {
        id: BREAKDOWN_TOTAL_FOOTER_ROW_ID,
        rowType: "breakdownTotalFooter",
        name: t("reports:total"),
        value: totalAmount ?? sumTopLevelBreakdownHierarchyAmount(hierarchy),
      },
    ],
    [t, hierarchy, totalAmount],
  );
  const { isGroupOpenByDefault, onRowGroupOpened } = useExpandedGroups(
    expandedGroupsStorageKey ?? "",
  );

  const columnDefs = useMemo<ColDef<BreakdownGridRow>[]>(
    () => [
      {
        field: "value",
        headerName: valueHeaderName,
        width: 170,
        type: FORMATTED_NUMERIC_COLUMN,
        context: {
          formattedNumeric: {
            getDisplayDecimals: () => displayDecimals,
          },
        },
        filter: "agNumberColumnFilter",
      },
    ],
    [displayDecimals, valueHeaderName],
  );

  return (
    <DataGrid
      containerStyle={{ height: 440 }}
      rowData={rowData}
      columnDefs={columnDefs}
      defaultColDef={{
        sortable: false,
        suppressHeaderMenuButton: true,
      }}
      autoGroupColumnDef={{
        headerName: t("reports:name"),
        field: "name",
        flex: 1,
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
      onRowDoubleClicked={(event) => {
        if (!onAccountDoubleClick || !event.data) {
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

        onAccountDoubleClick(accountId);
      }}
    />
  );
}
