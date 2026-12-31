import { startBalanceTotal } from "@/shared/transactions/booking-amount";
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

function addNativeBalance(sum: Money | undefined, row: TreeRow) {
  // A zero holding is valued without conversion. Require both reads to
  // confirm zero before treating it as neutral in an otherwise native sum.
  if (row.exactBalance === "0" && row.balanceInReferenceCurrency === 0)
    return sum;
  return row.exactReferenceBalance == null
    ? undefined
    : sum?.plus(row.exactReferenceBalance);
}

export function calculateReferenceCurrencyBalanceTotal(rows: TreeRow[]) {
  let sum = toMoney(0);
  let nativeSum: Money | undefined = startBalanceTotal();
  for (const row of rows) {
    if (row.nodeType !== "account") continue;
    if (row.balanceInReferenceCurrency == null) return null;
    sum = moneyAdd(sum, row.balanceInReferenceCurrency);
    nativeSum = addNativeBalance(nativeSum, row);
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
): DecimalGroupAggregation {
  const cached = cache.get(groupId);
  if (cached) return cached;
  let sum = toMoney(0);
  let nativeSum: Money | undefined = startBalanceTotal();
  let hasAccountDescendants = false;
  let hasMissingReferenceBalance = false;
  for (const child of rowsByParentKey.get(groupId) ?? []) {
    if (child.nodeType === "account") {
      nativeSum = addNativeBalance(nativeSum, child);
      hasAccountDescendants = true;
      if (child.balanceInReferenceCurrency == null)
        hasMissingReferenceBalance = true;
      else sum = moneyAdd(sum, child.balanceInReferenceCurrency);
    } else {
      const aggregation = calculateGroupAggregation(
        child.id,
        rowsByParentKey,
        cache,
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
  for (const row of rows) {
    if (row.nodeType === "accountGroup")
      calculateGroupAggregation(row.id, rowsByParentKey, cache);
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
