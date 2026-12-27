import type { TFunction } from "i18next";
import type { ClassificationNode } from "@/shared/classification/asset-class";
import { Unit } from "@/.prisma-client/enums";
import { getAssetClassLabel } from "@/shared/classification/asset-class";
import { getAccountTrackingMethodLabel } from "@/shared/accounts/account-tracking-method";
import {
  isReferenceCurrencyTotalFooterRow,
  type AccountsGridRow,
  type TreeRow,
} from "./rows";
export function getAccountListAssetClassValue(
  data: TreeRow | AccountsGridRow | undefined,
  assetClasses?: readonly ClassificationNode[],
  t?: TFunction<"common">,
): string | undefined {
  if (!data || isReferenceCurrencyTotalFooterRow(data)) {
    return undefined;
  }
  const label = (id: string | null | undefined) =>
    !id || (assetClasses && !assetClasses.some((node) => node.id === id))
      ? (t?.("unclassified") ?? "Unclassified")
      : getAssetClassLabel(id, assetClasses);
  if (data.nodeType === "accountGroup") {
    if (data.groupAssetClass === undefined) return undefined;
    return data.groupAssetClass === "Mixed"
      ? (t?.("mixed") ?? "Mixed")
      : label(data.groupAssetClass);
  }
  return label(data.assetClassId);
}

export function getAccountListPathValue(
  data: TreeRow | AccountsGridRow | undefined,
): string | undefined {
  if (
    !data ||
    isReferenceCurrencyTotalFooterRow(data) ||
    data.nodeType !== "account"
  )
    return undefined;
  return data.accountGroupPath?.length
    ? data.accountGroupPath.join(" / ")
    : undefined;
}

export function getAccountListTrackingMethodValue(
  data: TreeRow | AccountsGridRow | undefined,
  t?: TFunction<"common">,
): string | undefined {
  if (!data || isReferenceCurrencyTotalFooterRow(data)) return undefined;
  if (data.nodeType === "accountGroup") {
    if (data.groupTrackingMethod === undefined) return undefined;
    return data.groupTrackingMethod === "Mixed"
      ? (t?.("mixed") ?? "Mixed")
      : getAccountTrackingMethodLabel(data.groupTrackingMethod, t);
  }
  return getAccountTrackingMethodLabel(data.trackingMethod, t);
}

export function getAccountListUnitIdentifierDisplayValue(args: {
  data: TreeRow | AccountsGridRow | undefined;
  referenceCurrency: string;
}): string | null | undefined {
  const { data, referenceCurrency } = args;

  if (
    !data ||
    isReferenceCurrencyTotalFooterRow(data) ||
    data.nodeType !== "account"
  ) {
    return undefined;
  }
  if (!data.unit) return undefined;
  switch (data.unit) {
    case Unit.CURRENCY:
      return data.currency === referenceCurrency ? undefined : data.currency;
    case Unit.SECURITY:
      return data.symbol;
    case Unit.CRYPTOCURRENCY:
      return data.cryptocurrency;
  }
}

export function getAccountListBalanceValue(args: {
  data: TreeRow | AccountsGridRow | undefined;
  referenceCurrency: string;
}): number | null {
  const { data, referenceCurrency } = args;

  if (
    !data ||
    isReferenceCurrencyTotalFooterRow(data) ||
    data.nodeType !== "account" ||
    (data.unit === Unit.CURRENCY && data.currency === referenceCurrency)
  ) {
    return null;
  }
  return data.balance;
}
