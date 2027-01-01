import { amountColumn } from "../-amount";
import { useHistoryColumn } from "../-breakdown/-history-column";
import { createDisplayNumberFormatter } from "@/shared/units/unit-format";
import { useUserLocale } from "@/user-locale-context";
import { useDisplay, displayColumn } from "../-display";
import { useTranslation } from "react-i18next";
import type { ColDef } from "ag-grid-enterprise";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import { useMemo } from "react";
import {
  getReportRowLabel,
  ReportNameCell,
} from "../-breakdown/-account-label";
import { FORMATTED_NUMERIC_COLUMN } from "@/components/grid/column-types";
import {
  DataGrid,
  unsortableColumnDefaults,
} from "@/components/grid/data-grid";
import { useExpandedGroups } from "@/hooks/use-expanded-groups";
import type { GainsLossesBreakdownNode } from "./-gains-losses-breakdown-types";
import {
  GAINS_LOSSES_TOTAL_FOOTER_ROW_ID,
  type GainsLossesGridRow,
  type GainsLossesTotalFooterRow,
  flattenGainsLossesHierarchyRows,
  sumTopLevelRealizedGainLoss,
  sumTopLevelTotalGainLoss,
  sumTopLevelUnrealizedGainLoss,
} from "./-gains-losses-table-rows";

type GainsLossesTableProps = {
  grouping?: ReportingGrouping;
  totals?: Pick<
    GainsLossesBreakdownNode,
    "realizedGainLoss" | "unrealizedGainLoss" | "totalGainLoss"
  >;
  hierarchy: GainsLossesBreakdownNode[];
  displayDecimals?: number;
  expandedGroupsStorageKey: string;
  onUnitAccountDoubleClick?: (accountId: string) => void;
};

export function GainsLossesTable({
  grouping = "assetClass",
  totals,
  hierarchy,
  displayDecimals = 2,
  expandedGroupsStorageKey,
  onUnitAccountDoubleClick,
}: GainsLossesTableProps) {
  const { t } = useTranslation("reports");

  const rowData = useMemo(
    () => flattenGainsLossesHierarchyRows(hierarchy),
    [hierarchy],
  );
  const pinnedBottomRowData = useMemo<GainsLossesTotalFooterRow[]>(
    () => [
      {
        id: GAINS_LOSSES_TOTAL_FOOTER_ROW_ID,
        rowType: "gainsLossesTotalFooter",
        name: t("reports:total"),
        realizedGainLoss:
          totals?.realizedGainLoss ?? sumTopLevelRealizedGainLoss(hierarchy),
        unrealizedGainLoss:
          totals?.unrealizedGainLoss ??
          sumTopLevelUnrealizedGainLoss(hierarchy),
        totalGainLoss:
          totals?.totalGainLoss ?? sumTopLevelTotalGainLoss(hierarchy),
      },
    ],
    [t, hierarchy, totals],
  );
  const { isGroupOpenByDefault, onRowGroupOpened } = useExpandedGroups(
    expandedGroupsStorageKey,
  );

  const historyColumns = useHistoryColumn<GainsLossesGridRow>("gainsLosses");
  const display = useDisplay();
  const locale = useUserLocale();
  const columnDefs = useMemo<ColDef<GainsLossesGridRow>[]>(
    () => [
      {
        field: "totalGainLoss",
        headerName: t("reports:total"),
        initialWidth: 170,
        type: FORMATTED_NUMERIC_COLUMN,
        ...amountColumn<GainsLossesGridRow>(
          createDisplayNumberFormatter({ locale, decimals: displayDecimals }),
        ),
        filter: "agNumberColumnFilter",
        ...(display &&
          displayColumn<GainsLossesGridRow>(display, (row) =>
            "rowType" in row
              ? display.flow("gainsLosses")
              : display.gainLoss(row).total,
          )),
      },
      ...historyColumns,
    ],
    [t, displayDecimals, display, locale, historyColumns],
  );

  return (
    <DataGrid
      containerStyle={{ height: 440 }}
      rowData={rowData}
      columnDefs={columnDefs}
      defaultColDef={unsortableColumnDefaults}
      autoGroupColumnDef={{
        headerName:
          grouping === "assetClass"
            ? t("reports:classPath")
            : t("reports:structure"),
        field: "name",
        initialWidth: 475,
        suppressSizeToFit: true,
        filter: "agTextColumnFilter",
        wrapText: true,
        autoHeight: true,
        valueGetter: ({ data }: { data: GainsLossesGridRow | undefined }) =>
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
            "GainsLossesTable row is missing data. Row IDs must be stable and non-empty.",
          );
        }

        return data.id;
      }}
      isGroupOpenByDefault={isGroupOpenByDefault}
      onRowGroupOpened={onRowGroupOpened}
      onCellDoubleClicked={(event) => {
        if (!event.data || event.column.getColId() === "history") {
          return;
        }

        if (event.data.accountId)
          onUnitAccountDoubleClick?.(event.data.accountId);
      }}
    />
  );
}
