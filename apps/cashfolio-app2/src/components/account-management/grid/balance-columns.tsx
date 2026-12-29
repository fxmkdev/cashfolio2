import type { TFunction } from "i18next";
import { GridCellLoading } from "@/components/grid/grid-cell-loading";
import { type ColDef, type ICellRendererParams } from "ag-grid-enterprise";
import { FORMATTED_NUMERIC_COLUMN } from "@/components/grid/column-types";
import { getCurrencyDecimals } from "@/shared/units/unit-format";
import type { GroupBalanceAggregation } from "./reference-balance-aggregation";
import {
  isReferenceCurrencyTotalFooterRow,
  type AccountsGridRow,
} from "./rows";
import { shouldShowReferenceBalanceLoadingIndicator } from "../loading/reference-balance-loading";
import type { RefObject } from "react";
import type { AccountSetFilters } from "./use-set-filters";
import {
  getAccountListUnitIdentifierDisplayValue,
  getAccountListBalanceValue,
} from "./column-values";

type BalanceColumnOptions = {
  t: TFunction<"common">;
  unitFilter: AccountSetFilters["unitIdentifier"];
  referenceCurrency: string;
  isReferenceBalancesLoadingRef: RefObject<boolean>;
  balanceInReferenceCurrencyByGroupIdRef: RefObject<
    Map<string, GroupBalanceAggregation>
  >;
};
function buildUnitColumn({
  t,
  referenceCurrency,
  unitFilter,
}: BalanceColumnOptions): ColDef<AccountsGridRow> {
  return {
    colId: "unitIdentifier",
    headerName: t("accounts:unitHeader"),
    ...unitFilter,
    initialWidth: 180,
    resizable: true,
    valueGetter: ({ data }) =>
      getAccountListUnitIdentifierDisplayValue({ data, referenceCurrency }),
  };
}
function buildBalanceColumn(
  referenceCurrency: string,
  t: TFunction<"common">,
): ColDef<AccountsGridRow> {
  return {
    field: "balance",
    headerName: t("accounts:balance"),
    initialWidth: 130,
    type: FORMATTED_NUMERIC_COLUMN,
    filter: "agNumberColumnFilter",
    valueGetter: ({ data }) =>
      getAccountListBalanceValue({ data, referenceCurrency }),
  };
}
function renderReferenceBalance(
  {
    data,
    value,
    formatValue,
  }: ICellRendererParams<AccountsGridRow, number | null>,
  options: BalanceColumnOptions,
) {
  if (!data) return null;
  if (
    shouldShowReferenceBalanceLoadingIndicator({
      data,
      isReferenceBalancesLoading: options.isReferenceBalancesLoadingRef.current,
      balanceInReferenceCurrencyByGroupId:
        options.balanceInReferenceCurrencyByGroupIdRef.current,
    })
  ) {
    return <GridCellLoading label={options.t("accounts:loadingBalance")} />;
  }
  if (value == null) return null;
  return formatValue?.(value) ?? value.toString();
}
function buildReferenceBalanceColumn(
  options: BalanceColumnOptions,
): ColDef<AccountsGridRow> {
  const decimals = getCurrencyDecimals(options.referenceCurrency);
  return {
    field: "balanceInReferenceCurrency",
    headerName: options.t("accounts:referenceBalance", {
      currency: options.referenceCurrency,
    }),
    initialWidth: 170,
    type: FORMATTED_NUMERIC_COLUMN,
    context: { formattedNumeric: { getDisplayDecimals: () => decimals } },
    filter: "agNumberColumnFilter",
    valueGetter: ({ data }) => {
      if (!data) return null;
      if (isReferenceCurrencyTotalFooterRow(data))
        return data.balanceInReferenceCurrency;
      return data.balanceInReferenceCurrency;
    },
    cellRenderer: (
      params: ICellRendererParams<AccountsGridRow, number | null>,
    ) => renderReferenceBalance(params, options),
  };
}
export function buildAccountBalanceColumns(
  options: BalanceColumnOptions,
): ColDef<AccountsGridRow>[] {
  return [
    buildUnitColumn(options),
    buildBalanceColumn(options.referenceCurrency, options.t),
    buildReferenceBalanceColumn(options),
  ];
}
