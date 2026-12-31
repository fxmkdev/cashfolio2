import { startBookingTotal } from "@/shared/transactions/booking-amount";
import { moneyAdd, toMoney, toMoneyNumber, type Money } from "@/shared/money";
import type { TreeRow } from "./rows";

export type GroupBalanceAggregation = {
  sum: number;
  exactReferenceBalance?: string;
  hasAccountDescendants: boolean;
  hasMissingReferenceBalance: boolean;
};
type DecimalGroupAggregation = Omit<GroupBalanceAggregation, "sum"> & {
  sum: Money;
};
const EMPTY_GROUP_BALANCE_AGGREGATION_BY_GROUP_ID = new Map<
  string,
  GroupBalanceAggregation
>();

export function calculateReferenceCurrencyBalanceTotal(rows: TreeRow[]) {
  let sum = toMoney(0);
  let nativeSum: Money | undefined = startBookingTotal(rows.length);
  for (const row of rows) {
    if (row.nodeType !== "account") continue;
    if (row.balanceInReferenceCurrency == null) return null;
    sum = moneyAdd(sum, row.balanceInReferenceCurrency);
    nativeSum =
      row.exactReferenceBalance == null
        ? undefined
        : nativeSum?.plus(row.exactReferenceBalance);
  }
  return {
    balanceInReferenceCurrency: toMoneyNumber(nativeSum ?? sum),
    exactReferenceBalance: nativeSum?.toFixed(),
  };
}

function calculateGroupAggregation(
  groupId: string,
  rowsByParentKey: Map<string, TreeRow[]>,
  cache: Map<string, DecimalGroupAggregation>,
  zero: Money,
): DecimalGroupAggregation {
  const cached = cache.get(groupId);
  if (cached) return cached;
  let sum = toMoney(0);
  let nativeSum: Money | undefined = zero;
  let hasAccountDescendants = false;
  let hasMissingReferenceBalance = false;
  for (const child of rowsByParentKey.get(groupId) ?? []) {
    if (child.nodeType === "account") {
      nativeSum =
        child.exactReferenceBalance == null
          ? undefined
          : nativeSum?.plus(child.exactReferenceBalance);
      hasAccountDescendants = true;
      if (child.balanceInReferenceCurrency == null)
        hasMissingReferenceBalance = true;
      else sum = moneyAdd(sum, child.balanceInReferenceCurrency);
    } else {
      const aggregation = calculateGroupAggregation(
        child.id,
        rowsByParentKey,
        cache,
        zero,
      );
      sum = moneyAdd(sum, aggregation.sum);
      if (aggregation.hasAccountDescendants)
        nativeSum =
          aggregation.exactReferenceBalance == null
            ? undefined
            : nativeSum?.plus(aggregation.exactReferenceBalance);
      hasAccountDescendants ||= aggregation.hasAccountDescendants;
      hasMissingReferenceBalance ||= aggregation.hasMissingReferenceBalance;
    }
  }
  const result = {
    sum,
    hasAccountDescendants,
    hasMissingReferenceBalance,
    exactReferenceBalance:
      hasAccountDescendants && !hasMissingReferenceBalance
        ? nativeSum?.toFixed()
        : undefined,
  };
  cache.set(groupId, result);
  return result;
}

/** Preserve decimal precision through all ancestors before creating display values. */
export function calculateBalanceInReferenceCurrencyByGroupId(
  rowsByParentKey: Map<string, TreeRow[]>,
  rows: TreeRow[],
  enabled = true,
): Map<string, GroupBalanceAggregation> {
  if (!enabled) return EMPTY_GROUP_BALANCE_AGGREGATION_BY_GROUP_ID;
  const cache = new Map<string, DecimalGroupAggregation>();
  // Reuse the immutable zero with enough precision for the entire tree.
  const zero = startBookingTotal(rows.length);
  for (const row of rows) {
    if (row.nodeType === "accountGroup")
      calculateGroupAggregation(row.id, rowsByParentKey, cache, zero);
  }
  return new Map(
    [...cache].map(([id, aggregation]) => [
      id,
      {
        ...aggregation,
        sum: toMoneyNumber(
          aggregation.exactReferenceBalance ?? aggregation.sum,
        ),
      },
    ]),
  );
}
