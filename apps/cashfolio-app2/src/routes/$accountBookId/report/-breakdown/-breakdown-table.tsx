import { Stack, Text } from "@mantine/core";
import { difference } from "../-history/yearly-history";
import type { BreakdownComparison } from "./-use-breakdown-comparisons";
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
  const locale = useUserLocale();

  const baseline = comparison?.values;
  const comparing = !!comparison;
  const rowData = useMemo(
    () =>
      flattenBreakdownHierarchyRows(
        hierarchy,
        averages,
        labelFor,
        unvaluedRows,
        baseline,
      ),
    [hierarchy, averages, labelFor, unvaluedRows, baseline],
  );
  const pinnedBottomRowData = useMemo<BreakdownTotalFooterRow[]>(
    () => [
      {
        id: BREAKDOWN_TOTAL_FOOTER_ROW_ID,
        rowType: "breakdownTotalFooter",
        name: t("reports:total"),
        value:
          comparing && unvaluedRows?.length && !hierarchy.length
            ? null
            : (totalAmount ?? sumTopLevelBreakdownHierarchyAmount(hierarchy)),
        baseline: baseline?.total,
        average: averages?.total,
      },
    ],
    [t, hierarchy, totalAmount, averages, baseline, unvaluedRows, comparing],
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
        flex: averageTooltip || comparison ? 1 : null,
        ...((averageTooltip || comparison) && {
          minWidth: 114,
          maxWidth: 170,
        }),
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
    const referenceColumn = (
      field: "average" | "baseline",
      headerName: string,
      headerTooltip: string,
    ): ColDef<BreakdownGridRow> => {
      const formatter = createDisplayNumberFormatter({
        locale,
        decimals: displayDecimals,
      });
      return {
        field,
        headerName,
        headerTooltip,
        initialFlex: 1.2,
        minWidth: comparison ? 110 : 130,
        maxWidth: 180,
        wrapHeaderText: true,
        autoHeaderHeight: true,
        type: FORMATTED_NUMERIC_COLUMN,
        filter: "agNumberColumnFilter",
        valueFormatter: ({ value }) =>
          value == null ? "—" : formatter.format(value),
      };
    };
    if (comparison) {
      const signed = new Intl.NumberFormat(locale, {
        minimumFractionDigits: displayDecimals,
        maximumFractionDigits: displayDecimals,
        signDisplay: "exceptZero",
      });
      const percent = new Intl.NumberFormat(locale, {
        style: "percent",
        maximumFractionDigits: 1,
        signDisplay: "exceptZero",
      });
      columns.push(
        referenceColumn("baseline", comparison.label, comparison.caption),
        {
          colId: "change",
          headerName: t("reports:categoryChange"),
          headerTooltip: t("reports:sortChangeHelp"),
          wrapHeaderText: true,
          autoHeaderHeight: true,
          sortable: true,
          sortingOrder: ["desc", "asc", null],
          comparator: (
            a: number | null,
            b: number | null,
            _a,
            _b,
            descending,
          ) => {
            if (a == null || b == null)
              return (
                (Number(a == null) - Number(b == null)) * (descending ? -1 : 1)
              );
            return Math.abs(a) - Math.abs(b);
          },
          type: "numericColumn",
          minWidth: 110,
          initialFlex: 1,
          maxWidth: 175,
          valueGetter: ({ data }) =>
            data?.value == null || data.baseline == null
              ? null
              : difference(data.value, data.baseline).amount,
          valueFormatter: ({ value }) =>
            value == null ? "—" : signed.format(value),
          cellRenderer: ({
            data,
            valueFormatted,
          }: ICellRendererParams<BreakdownGridRow>) => {
            if (data?.value == null || data.baseline == null) return "—";
            const { rate } = difference(data.value, data.baseline);
            return (
              <Stack gap={0} align="flex-end" justify="center" h="100%">
                <Text size="sm" lh={1.3}>
                  {valueFormatted}
                </Text>
                {rate != null && (
                  <Text size="xs" lh={1.3} c="dimmed">
                    {percent.format(rate)}
                  </Text>
                )}
              </Stack>
            );
          },
        },
      );
    }
    if (averageTooltip)
      columns.push(
        referenceColumn("average", averageLabel ?? t("reports:averageColumn"), averageTooltip),
      );
    return columns;
  }, [
    displayDecimals,
    valueHeaderName,
    averageLabel,
    comparison,
    averageTooltip,
    unvaluedRows,
    locale,
  ]);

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

        if (event.column.getColId() === "baseline") {
          if (comparison?.previousPeriod && event.data.baseline != null)
            onAccountDoubleClick(accountId, comparison.previousPeriod);
          return;
        }
        onAccountDoubleClick(accountId);
      }}
    />
  );
}
