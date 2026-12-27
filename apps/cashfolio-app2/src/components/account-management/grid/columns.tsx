import { useReportLabels } from "@/hooks/use-report-labels";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useDisplayClasses } from "./use-display-classes";
import { buildAccountGainLossColumns } from "../gain-loss/columns";
import { buildAccountReturnColumn } from "../returns/columns";
import { useUserLocale } from "@/user-locale-context";
import { useMemo, useRef } from "react";
import { type ColDef, type ColGroupDef } from "ag-grid-enterprise";
import { type AccountsGridRow } from "./rows";
import type { AccountTreeColumnParams } from "./column-types";
import { buildAccountBalanceColumns } from "./balance-columns";
import { buildAccountMetadataColumns } from "./metadata-columns";
import { buildAccountActionsColumn } from "./actions-column";
import { useAccountSetFilters } from "./use-set-filters";

type ColumnDefs = (ColDef<AccountsGridRow> | ColGroupDef<AccountsGridRow>)[];
type ColumnOptions = Omit<
  AccountTreeColumnParams,
  | "rowsByParentKey"
  | "isReferenceBalancesLoading"
  | "balanceInReferenceCurrencyByGroupId"
  | "filterContext"
>;
function useReferenceBalanceColumnRefs(params: AccountTreeColumnParams) {
  const isReferenceBalancesLoadingRef = useRef(
    params.isReferenceBalancesLoading,
  );
  isReferenceBalancesLoadingRef.current = params.isReferenceBalancesLoading;
  const balanceInReferenceCurrencyByGroupIdRef = useRef(
    params.balanceInReferenceCurrencyByGroupId,
  );
  balanceInReferenceCurrencyByGroupIdRef.current =
    params.balanceInReferenceCurrencyByGroupId;
  return useMemo(
    () => ({
      isReferenceBalancesLoadingRef,
      balanceInReferenceCurrencyByGroupIdRef,
    }),
    [isReferenceBalancesLoadingRef, balanceInReferenceCurrencyByGroupIdRef],
  );
}
function buildAccountTreeColumns(
  params: ColumnOptions,
  balanceColumns: ColDef<AccountsGridRow>[],
  metadataColumns: ColDef<AccountsGridRow>[],
  locale: string,
  returnGroup: ReturnType<typeof useReportLabels>["returnGroup"],
  t: TFunction<string>,
): ColumnDefs {
  const { isEquityTab, referenceCurrency, gainLossData, isGainLossLoading } =
    params;
  return [
    ...(!isEquityTab
      ? [
          ...balanceColumns,
          buildAccountGainLossColumns(
            {
              referenceCurrency,
              data: gainLossData,
              loading: isGainLossLoading ?? false,
            },
            t,
          ),
          ...(params.showReturn
            ? [
                buildAccountReturnColumn(
                  {
                    returnGroup,
                    basis: params.returnBasis,
                    data: params.returnData,
                    loading: params.isReturnLoading,
                    completedIds: params.completedReturnIds,
                    onOpen: params.onOpenReturn,
                    locale,
                  },
                  t,
                ),
              ]
            : []),
          ...metadataColumns,
        ]
      : []),
    buildAccountActionsColumn(params),
  ];
}
function useAccountColumnOptions(params: AccountTreeColumnParams) {
  const {
    grouping = "accountStructure",
    gainLossData,
    isGainLossLoading,
    showReturn,
    returnBasis,
    returnData,
    isReturnLoading,
    completedReturnIds,
    onOpenReturn,
    isEquityTab,
    categoryType,
    referenceCurrency,
    onMoveRow,
    onEditRow,
    onAddChild,
    onUnarchiveRow,
    unarchivePending,
    onArchiveRow,
    onDeleteRow,
  } = params;
  return useMemo(
    () => ({
      grouping,
      gainLossData,
      isGainLossLoading,
      showReturn,
      returnBasis,
      returnData,
      isReturnLoading,
      completedReturnIds,
      onOpenReturn,
      isEquityTab,
      categoryType,
      referenceCurrency,
      onMoveRow,
      onEditRow,
      onAddChild,
      onUnarchiveRow,
      unarchivePending,
      onArchiveRow,
      onDeleteRow,
    }),
    [
      grouping,
      gainLossData,
      isGainLossLoading,
      showReturn,
      returnBasis,
      returnData,
      isReturnLoading,
      completedReturnIds,
      onOpenReturn,
      isEquityTab,
      categoryType,
      referenceCurrency,
      onMoveRow,
      onEditRow,
      onAddChild,
      onUnarchiveRow,
      unarchivePending,
      onArchiveRow,
      onDeleteRow,
    ],
  );
}

export function useAccountTreeColumnDefs(
  params: AccountTreeColumnParams,
): ColumnDefs {
  const { t } = useTranslation("common");
  const { returnGroup } = useReportLabels();
  const assetClasses = useDisplayClasses();
  const locale = useUserLocale();
  const filters = useAccountSetFilters(params.filterContext);
  const refs = useReferenceBalanceColumnRefs(params);
  const options = useAccountColumnOptions(params);
  const balanceColumns = useMemo(
    () =>
      buildAccountBalanceColumns({
        t,
        referenceCurrency: options.referenceCurrency,
        ...refs,
        unitFilter: filters.unitIdentifier,
      }),
    [options.referenceCurrency, refs, filters, t],
  );
  const metadataColumns = useMemo(
    () =>
      buildAccountMetadataColumns({
        t,
        grouping: options.grouping,
        assetClasses,
        filters,
      }),
    [options.grouping, assetClasses, filters, t],
  );
  return useMemo(
    () =>
      buildAccountTreeColumns(
        options,
        balanceColumns,
        metadataColumns,
        locale,
        returnGroup,
        t,
      ),
    [options, balanceColumns, metadataColumns, locale, returnGroup, t],
  );
}
