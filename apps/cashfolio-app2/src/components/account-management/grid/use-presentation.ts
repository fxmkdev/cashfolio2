import { useBookNames } from "@/book-names-context";
import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import { useDisplayClasses } from "./use-display-classes";
import type { AccountGainLossSummaries } from "@/shared/accounts/account-gain-loss";
import type { ReportingGrouping } from "@/shared/reporting/reporting-grouping";
import { buildAssetClassTree } from "./asset-class-tree";
import { projectAssetClassGainLoss } from "../gain-loss/asset-class-projection";
import { buildAccountFilterContext } from "./filter-context";
import { useRowsWithGroupTrackingMethods } from "./tracking-method-summaries";
import {
  useRowsByParentKey,
  useRowsWithGroupAssetClasses,
  useBalanceInReferenceCurrencyByGroupId,
  useReferenceCurrencyBalanceTotal,
} from "./group-summaries";
import {
  REFERENCE_CURRENCY_TOTAL_FOOTER_ROW_ID,
  toAccountGridTreeRow,
  type TreeRow,
  type ReferenceCurrencyTotalFooterRow,
} from "./rows";

function useRowsWithGroupSummaries(projectedRows: TreeRow[], enabled: boolean) {
  const children = useRowsByParentKey(projectedRows);
  const balanceInReferenceCurrencyByGroupId =
    useBalanceInReferenceCurrencyByGroupId(children, projectedRows, enabled);
  const classifiedRows = useRowsWithGroupAssetClasses(
    children,
    projectedRows,
    enabled,
  );
  const trackedRows = useRowsWithGroupTrackingMethods(
    children,
    classifiedRows,
    enabled,
  );
  const rows = useMemo(
    () =>
      trackedRows.map((row) => {
        if (row.nodeType !== "accountGroup") return row;
        const aggregation = balanceInReferenceCurrencyByGroupId.get(row.id);
        const balanceInReferenceCurrency =
          !aggregation?.hasAccountDescendants ||
          aggregation.hasMissingReferenceBalance
            ? null
            : aggregation.sum;
        return row.balanceInReferenceCurrency === balanceInReferenceCurrency &&
          row.exactReferenceBalance === aggregation?.exactReferenceBalance
          ? row
          : {
              ...row,
              balanceInReferenceCurrency,
              exactReferenceBalance: aggregation?.exactReferenceBalance,
            };
      }),
    [trackedRows, balanceInReferenceCurrencyByGroupId],
  );
  return { rows, balanceInReferenceCurrencyByGroupId };
}

/** Presentation only: requests and mutations stay with the production controller. */
export function useAccountsPresentation({
  sourceRows: storedRows,
  grouping,
  isEquityTab,
  gainLossData,
}: {
  sourceRows: TreeRow[];
  grouping: ReportingGrouping;
  isEquityTab: boolean;
  gainLossData?: AccountGainLossSummaries;
}) {
  const { t } = useTranslation("common");
  const classes = useDisplayClasses();
  const names = useBookNames();
  const sourceRows = useMemo(
    () =>
      storedRows.map((row) => {
        const item =
          row.nodeType === "account"
            ? names.accounts.get(row.id)
            : names.groups.get(row.id);
        if (!item) return row;
        const name =
          row.nodeType === "account"
            ? names.account(row.id, row.name)
            : names.group(row.id, row.name);
        return { ...row, name, searchNames: names.aliases([item]) };
      }),
    [storedRows, names],
  );
  const projectedRows = useMemo(
    () =>
      grouping === "assetClass"
        ? buildAssetClassTree(sourceRows, classes, t)
        : sourceRows,
    [grouping, sourceRows, classes, t],
  );
  const { rows, balanceInReferenceCurrencyByGroupId } =
    useRowsWithGroupSummaries(projectedRows, !isEquityTab);
  const gridRows = useMemo(
    () =>
      rows.map((row) =>
        toAccountGridTreeRow(
          row.isVirtualArchivedGroup ? { ...row, name: t("archived") } : row,
        ),
      ),
    [rows, t],
  );
  const filterContext = useMemo(
    () => buildAccountFilterContext(sourceRows, rows, classes, t),
    [sourceRows, rows, classes, t],
  );
  const rowsByParentKey = useRowsByParentKey(gridRows);
  const projectedGainLoss = useMemo(
    () =>
      grouping === "assetClass"
        ? projectAssetClassGainLoss(gainLossData, projectedRows)
        : gainLossData,
    [grouping, gainLossData, projectedRows],
  );
  const total = useReferenceCurrencyBalanceTotal(rows, !isEquityTab);
  const pinnedBottomRowData: ReferenceCurrencyTotalFooterRow[] | undefined =
    isEquityTab
      ? undefined
      : [
          {
            id: REFERENCE_CURRENCY_TOTAL_FOOTER_ROW_ID,
            rowType: "referenceCurrencyTotalFooter",
            name: t("accounts:total"),
            balanceInReferenceCurrency:
              total?.balanceInReferenceCurrency ?? null,
            exactReferenceBalance: total?.exactReferenceBalance,
          },
        ];
  return {
    filterContext,
    rows: gridRows,
    rowsByParentKey,
    balanceInReferenceCurrencyByGroupId,
    gainLossData: projectedGainLoss,
    pinnedBottomRowData,
  };
}
