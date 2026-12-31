import { isReferenceCurrencyUnit } from "@/shared/units/reference-currency-display";
import type { TFunction } from "i18next";
import { Unit } from "@/.prisma-client/enums";
import { assetClassOptions } from "@/shared/classification/asset-class";
import { getAccountTrackingMethodLabel } from "@/shared/accounts/account-tracking-method";
import {
  isReferenceCurrencyTotalFooterRow,
  type AccountsGridRow,
  type TreeRow,
} from "./rows";

const defaultPaths = new Map(
  assetClassOptions.map(({ value, label }) => [value, label]),
);

export function accountClassId(data: TreeRow | AccountsGridRow | undefined) {
  if (!data || isReferenceCurrencyTotalFooterRow(data)) return undefined;
  return data.nodeType === "accountGroup"
    ? data.groupAssetClass
    : (data.assetClassId ?? null);
}

export function getAccountListAssetClassValue(
  data: TreeRow | AccountsGridRow | undefined,
  paths: ReadonlyMap<string, string> = defaultPaths,
  t?: TFunction<"common">,
): string | undefined {
  const id = accountClassId(data);
  if (id === undefined) return undefined;
  if (
    id === "Mixed" &&
    data &&
    "nodeType" in data &&
    data.nodeType === "accountGroup"
  )
    return t?.("mixed") ?? "Mixed";
  return (
    (id ? paths.get(id) : undefined) ?? t?.("unclassified") ?? "Unclassified"
  );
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
      return isReferenceCurrencyUnit({
        unit: data.unit,
        currency: data.currency,
        referenceCurrency,
      })
        ? undefined
        : data.currency;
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
    isReferenceCurrencyUnit({
      unit: data.unit,
      currency: data.currency,
      referenceCurrency,
    })
  ) {
    return null;
  }
  return data.balance;
}
