import { useTranslation } from "react-i18next";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import { useMemo } from "react";
import { useReportLabels } from "@/hooks/use-report-labels";
import { useUserLocale } from "@/user-locale-context";
import { createDisplayNumberFormatter } from "@/shared/units/unit-format";
import type { CategoryAverages } from "./-use-breakdown-averages";
import { getReportRowLabel, ReportNameCell } from "./-account-label";
import { FORMATTED_NUMERIC_COLUMN } from "@/components/grid/column-types";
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

type BreakdownTableProps = {
  averages?: CategoryAverages;
  averageLabel?: string;
  averageTooltip?: string;
  totalAmount?: number;
  unvaluedRows?: UnvaluedRow[];
  hierarchy: BreakdownHierarchyNode[];
  valueHeaderName: string;
  displayDecimals?: number;
  onAccountDoubleClick?: (accountId: string) => void;
  expandedGroupsStorageKey?: string;
};

export function BreakdownTable({
  averages,
  averageLabel,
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
  const locale = useUserLocale();

  const rowData = useMemo(
    () =>
      flattenBreakdownHierarchyRows(
        hierarchy,
        averages,
        labelFor,
        unvaluedRows,
      ),
    [hierarchy, averages, labelFor, unvaluedRows],
  );
  const pinnedBottomRowData = useMemo<BreakdownTotalFooterRow[]>(
    () => [
      {
        id: BREAKDOWN_TOTAL_FOOTER_ROW_ID,
        rowType: "breakdownTotalFooter",
        name: t("reports:total"),
        value: totalAmount ?? sumTopLevelBreakdownHierarchyAmount(hierarchy),
        average: averages?.total,
      },
    ],
    [t, hierarchy, totalAmount, averages],
  );
  const { isGroupOpenByDefault, onRowGroupOpened } = useExpandedGroups(
    expandedGroupsStorageKey ?? "",
  );

  const columnDefs = useMemo<ColDef<BreakdownGridRow>[]>(() => {
    const columns: ColDef<BreakdownGridRow>[] = [
      {
        field: "value",
        headerName: valueHeaderName,
        initialWidth: 170,
        flex: averageTooltip ? 1 : null,
        ...(averageTooltip && { minWidth: 114, maxWidth: 170 }),
        type: FORMATTED_NUMERIC_COLUMN,
        context: {
          formattedNumeric: {
            getDisplayDecimals: () => displayDecimals,
          },
        },
        ...(unvaluedRows?.length && {
          cellRenderer: ({ value, valueFormatted }: ICellRendererParams) =>
            value == null ? "—" : valueFormatted,
        }),
        filter: "agNumberColumnFilter",
      },
    ];
    if (averageTooltip) {
      const formatter = createDisplayNumberFormatter({
        locale,
        decimals: displayDecimals,
      });
      columns.push({
        field: "average",
        headerName: averageLabel,
        headerTooltip: averageTooltip,
        initialFlex: 1.2,
        minWidth: 130,
        maxWidth: 180,
        wrapHeaderText: true,
        autoHeaderHeight: true,
        type: FORMATTED_NUMERIC_COLUMN,
        filter: "agNumberColumnFilter",
        valueFormatter: ({ value }) =>
          value == null ? "—" : formatter.format(value),
      });
    }
    return columns;
  }, [
    displayDecimals,
    valueHeaderName,
    averageLabel,
    averageTooltip,
    unvaluedRows,
    locale,
  ]);

  return (
    <DataGrid
      containerStyle={{ height: 440 }}
      rowData={rowData}
      columnDefs={columnDefs}
      defaultColDef={unsortableColumnDefaults}
      autoGroupColumnDef={{
        headerName: t("reports:name"),
        field: "name",
        initialFlex: 2,
        minWidth: 200,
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
