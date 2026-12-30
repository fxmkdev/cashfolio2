import { toMoney, type Money } from "../../../shared/money";
import type { BreakdownHierarchyAccumulatorItem } from "../breakdown/period-breakdown-state";
import {
  isCash,
  splitCash,
  type CashTransaction,
  type CashBooking,
  type CashParts,
} from "../flow-of-funds/cash-transfers";

export type PeriodCashFlowTransaction = CashTransaction;
export type CashActivity = CashParts & {
  transaction: CashTransaction;
  settlements: { leg: CashBooking; amount: Money; counterpart?: CashBooking }[];
};

export async function computePeriodCashFlow(args: {
  transactions: PeriodCashFlowTransaction[];
  convertBookingToReference: (
    booking: Omit<CashBooking, "account" | "id">,
  ) => Promise<Money | null>;
  periodStart?: Date;
  periodEndExclusive?: Date;
  onActivity?: (activity: CashActivity) => void;
}) {
  const convert = ({ id: _id, account: _account, ...input }: CashBooking) =>
    args.convertBookingToReference(input);
  let cashFlow = toMoney(0);
  let skippedCount = 0;
  const cashFlowAmountByAccountId = new Map<
    string,
    BreakdownHierarchyAccumulatorItem
  >();
  for (const transaction of args.transactions) {
    const internal =
      transaction.bookings.length > 1 && transaction.bookings.every(isCash);
    if (internal && !args.onActivity) continue;
    const parts = await splitCash(transaction, convert);
    if (parts.unpriced.length) skippedCount++;
    const settlements: CashActivity["settlements"] = [];
    for (const { counterpart, ...leg } of internal ? [] : parts.external) {
      if (
        (args.periodStart && leg.date < args.periodStart) ||
        (args.periodEndExclusive && leg.date >= args.periodEndExclusive)
      )
        continue;
      const amount = await convert(leg);
      if (amount == null) {
        // Allocation still needs the native quantity for an incomplete position.
        parts.unpriced.push(counterpart ? { ...leg, counterpart } : leg);
        skippedCount++;
        continue;
      }
      settlements.push({ leg, amount, counterpart });
      cashFlow = cashFlow.plus(amount);
      const { id, name, groupId } = leg.account;
      cashFlowAmountByAccountId.set(id, {
        accountId: id,
        accountName: name,
        groupId,
        amount: amount.plus(cashFlowAmountByAccountId.get(id)?.amount ?? 0),
      });
    }
    args.onActivity?.({ ...parts, transaction, settlements });
  }
  return { cashFlow, skippedCount, cashFlowAmountByAccountId };
}
