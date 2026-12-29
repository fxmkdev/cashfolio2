import type { TFunction } from "i18next";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import {
  classificationOptions,
  type ClassificationNode,
} from "@/shared/classification/asset-class";
import { Text } from "@mantine/core";
import { type ColDef, type ICellRendererParams } from "ag-grid-enterprise";
import { type AccountsGridRow } from "./rows";
import type { AccountSetFilters } from "./use-set-filters";
import {
  getAccountListPathValue,
  accountClassId,
  getAccountListAssetClassValue,
  getAccountListTrackingMethodValue,
} from "./column-values";
export function buildAccountMetadataColumns({
  t,
  grouping,
  assetClasses,
  filters,
}: {
  grouping: ReportingGrouping;
  t: TFunction<"common">;
  assetClasses: readonly ClassificationNode[];
  filters: AccountSetFilters;
}): ColDef<AccountsGridRow>[] {
  const paths = new Map(
    classificationOptions(assetClasses).map(({ value, label }) => [
      value,
      label,
    ]),
  );
  return [
    grouping === "assetClass"
      ? ({
          colId: "path",
          headerName: t("accounts:groupHeader"),
          initialWidth: 220,
          resizable: true,
          sortable: false,
          ...filters.path,
          valueGetter: ({ data }) => getAccountListPathValue(data),
          tooltipValueGetter: ({ data }) => getAccountListPathValue(data),
        } satisfies ColDef<AccountsGridRow>)
      : ({
          colId: "assetClass",
          headerName: t("accounts:assetClass"),
          initialWidth: 220,
          resizable: true,
          sortable: false,
          ...filters.assetClass,
          valueGetter: ({ data }) =>
            getAccountListAssetClassValue(data, paths, t),
          tooltipValueGetter: ({ data }) =>
            getAccountListAssetClassValue(data, paths, t),
          cellRenderer: ({
            data,
            value,
          }: ICellRendererParams<AccountsGridRow, string | undefined>) =>
            value === t("unclassified") &&
            !paths.has(accountClassId(data) ?? "") ? (
              <Text component="span" inherit c="dimmed">
                {value}
              </Text>
            ) : (
              (value ?? null)
            ),
        } satisfies ColDef<AccountsGridRow>),
    {
      colId: "trackingMethod",
      headerName: t("accounts:tracking"),
      initialWidth: 220,
      resizable: true,
      sortable: false,
      ...filters.trackingMethod,
      valueGetter: ({ data }) => getAccountListTrackingMethodValue(data, t),
      tooltipValueGetter: ({ data }) =>
        getAccountListTrackingMethodValue(data, t),
    } satisfies ColDef<AccountsGridRow>,
  ];
}
