import { EquityAccountSubtype } from "../../../.prisma-client/enums";
import type { PeriodBaseData } from "./period-base-data-types";

type RangeInputs = Pick<
  PeriodBaseData,
  | "equityBookings"
  | "explicitCounterparts"
  | "cashFlowTransactions"
  | "holdingTransactions"
  | "executionResidualTransactions"
>;

/** Apply the single-period query predicates to complete transactions from a
 * contiguous range. In particular a cash leg can count before completion. */
export function selectHistoryPeriodInputs(
  range: RangeInputs,
  selection: PeriodBaseData["selection"],
  holdingIds: Set<string>,
  cashIds: Set<string>,
): RangeInputs {
  const inPeriod = (date: Date) =>
    date >= selection.from && date < selection.queryEndExclusive;
  const equityBookings = range.equityBookings.filter(({ date }) =>
    inPeriod(date),
  );
  const explicit = new Set(
    equityBookings
      .filter(
        (row) => row.equityAccountSubtype === EquityAccountSubtype.GAIN_LOSS,
      )
      .map((row) => row.transactionId),
  );
  return {
    equityBookings,
    explicitCounterparts: range.explicitCounterparts.filter((row) =>
      explicit.has(row.transactionId),
    ),
    cashFlowTransactions: range.cashFlowTransactions.filter(({ bookings }) =>
      bookings.some((leg) => cashIds.has(leg.account.id) && inPeriod(leg.date)),
    ),
    holdingTransactions: range.holdingTransactions.filter(
      ({ bookings }) =>
        bookings.every((leg) => leg.date < selection.queryEndExclusive) &&
        bookings.some(
          (leg) => holdingIds.has(leg.accountId) && inPeriod(leg.date),
        ),
    ),
    executionResidualTransactions: range.executionResidualTransactions.filter(
      ({ bookings }) =>
        bookings.every((leg) => leg.date < selection.queryEndExclusive) &&
        bookings.some((leg) => inPeriod(leg.date)),
    ),
  };
}
