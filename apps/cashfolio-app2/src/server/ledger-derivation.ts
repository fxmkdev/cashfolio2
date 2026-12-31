import { isReferenceCurrencyUnit } from "@/shared/units/reference-currency-display";
import { startBookingTotal } from "@/shared/transactions/booking-amount";
import { formatUtcDate } from "@/shared/date";
import type { Money } from "../shared/money";
import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "../.prisma-client/enums";
import { moneyAdd, toMoney, toMoneyNumber } from "../shared/money";

export type LedgerDerivedAccount = {
  type: AccountType;
  equityAccountSubtype: EquityAccountSubtype | null;
  unit: Unit | null;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
};

export type LedgerDerivedBooking = {
  id: string;
  date: Date;
  description: string | null;
  value: Money;
  valueInReferenceCurrency: Money | null;
  unit: Unit | null;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  transactionId: string;
  transactionDescription: string | null;
  counterpartyAccounts: { id: string; name: string }[];
  isOpeningBalancesTransaction: boolean;
};

export type LedgerDerivedRow = {
  id: string;
  transactionId: string;
  bookingValue: number;
  exactAmount?: string;
  exactBalance?: string;
  date: string;
  counterpartyAccounts: { id: string; name: string }[];
  description: string;
  hasBookingDescription?: boolean;
  unit: Unit | null;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  isOpeningBalancesTransaction: boolean;
  debit: number | null;
  credit: number | null;
  referenceDebit: number | null;
  referenceCredit: number | null;
  balance: number | null;
  isVirtualCarryOver: boolean;
};

type LedgerDerivationContext = {
  referenceCurrency?: string;
  negate: boolean;
  isEquity: boolean;
  hasPeriodFilter: boolean;
  hasBookingsBeforePeriod: boolean;
};

function shouldNegate(
  type: AccountType,
  equityAccountSubtype: EquityAccountSubtype | null,
): boolean {
  return (
    type === AccountType.EQUITY &&
    equityAccountSubtype !== EquityAccountSubtype.EXPENSE
  );
}

function buildLedgerRowsFromBookings(args: {
  account: LedgerDerivedAccount;
  bookings: LedgerDerivedBooking[];
  context: LedgerDerivationContext;
  baseBalanceBeforePeriod: ReturnType<typeof toMoney>;
}): LedgerDerivedRow[] {
  const { account, bookings, context, baseBalanceBeforePeriod } = args;
  const { negate, isEquity, hasPeriodFilter, hasBookingsBeforePeriod } =
    context;

  let runningBalance: Money | undefined = startBookingTotal(
    bookings.length + 1,
  );
  if (hasPeriodFilter && !isEquity) {
    runningBalance = runningBalance.plus(baseBalanceBeforePeriod);
  }
  let runningEquityReferenceBalance = toMoney(0);
  let equityReferenceBalanceHasGap = false;

  const rowsAscending = bookings.map((booking) => {
    const rawValue = toMoney(booking.value);
    const signedValue = negate ? rawValue.neg() : rawValue;
    // Once a converted posting contributes, all later balances include it.
    if (
      isEquity &&
      (!hasPeriodFilter ||
        !isReferenceCurrencyUnit({
          unit: booking.unit,
          currency: booking.currency,
          referenceCurrency: context.referenceCurrency,
        }))
    )
      runningBalance = undefined;
    runningBalance = runningBalance?.plus(signedValue);

    const signedReferenceValue =
      booking.valueInReferenceCurrency == null
        ? null
        : negate
          ? toMoney(booking.valueInReferenceCurrency).neg()
          : toMoney(booking.valueInReferenceCurrency);

    if (isEquity && hasPeriodFilter) {
      if (signedReferenceValue == null) {
        equityReferenceBalanceHasGap = true;
        runningBalance = undefined;
      } else if (!equityReferenceBalanceHasGap) {
        runningEquityReferenceBalance = moneyAdd(
          runningEquityReferenceBalance,
          signedReferenceValue,
        );
      }
    }

    const balance =
      runningBalance ??
      (hasPeriodFilter && !equityReferenceBalanceHasGap
        ? runningEquityReferenceBalance
        : null);
    const valueSign = signedValue.comparedTo(0);
    const referenceSign = signedReferenceValue?.comparedTo(0) ?? 0;

    return {
      id: booking.id,
      transactionId: booking.transactionId,
      bookingValue: toMoneyNumber(rawValue),
      exactAmount: rawValue.abs().toFixed(),
      exactBalance: runningBalance?.toFixed(),
      date: formatUtcDate(booking.date),
      counterpartyAccounts: booking.counterpartyAccounts,
      description: booking.description || booking.transactionDescription || "",
      ...(booking.isOpeningBalancesTransaction && booking.description
        ? { hasBookingDescription: true }
        : {}),
      unit: booking.unit,
      currency: booking.currency,
      cryptocurrency: booking.cryptocurrency,
      symbol: booking.symbol,
      tradeCurrency: booking.tradeCurrency,
      isOpeningBalancesTransaction: booking.isOpeningBalancesTransaction,
      debit: negate
        ? valueSign < 0
          ? toMoneyNumber(signedValue.neg())
          : null
        : valueSign > 0
          ? toMoneyNumber(signedValue)
          : null,
      credit: negate
        ? valueSign > 0
          ? toMoneyNumber(signedValue)
          : null
        : valueSign < 0
          ? toMoneyNumber(signedValue.neg())
          : null,
      referenceDebit:
        signedReferenceValue == null
          ? null
          : negate
            ? referenceSign < 0
              ? toMoneyNumber(signedReferenceValue.neg())
              : null
            : referenceSign > 0
              ? toMoneyNumber(signedReferenceValue)
              : null,
      referenceCredit:
        signedReferenceValue == null
          ? null
          : negate
            ? referenceSign > 0
              ? toMoneyNumber(signedReferenceValue)
              : null
            : referenceSign < 0
              ? toMoneyNumber(signedReferenceValue.neg())
              : null,
      balance: balance == null ? null : toMoneyNumber(balance),
      isVirtualCarryOver: false,
    } satisfies LedgerDerivedRow;
  });

  const rows: LedgerDerivedRow[] = [...rowsAscending].reverse();
  if (hasPeriodFilter && !isEquity && hasBookingsBeforePeriod) {
    rows.push({
      id: "virtual-carry-over",
      transactionId: "virtual-carry-over",
      bookingValue: 0,
      date: "",
      counterpartyAccounts: [],
      description: "Balance carried forward",
      unit: account.unit,
      currency: account.currency,
      cryptocurrency: account.cryptocurrency,
      symbol: account.symbol,
      tradeCurrency: account.tradeCurrency,
      isOpeningBalancesTransaction: false,
      debit: null,
      credit: null,
      referenceDebit: null,
      referenceCredit: null,
      balance: toMoneyNumber(baseBalanceBeforePeriod),
      exactBalance: baseBalanceBeforePeriod.toFixed(),
      isVirtualCarryOver: true,
    });
  }

  return rows;
}

export function deriveLedgerPresentationData(args: {
  account: LedgerDerivedAccount;
  bookings: LedgerDerivedBooking[];
  hasPeriodFilter: boolean;
  referenceCurrency?: string;
  balanceBeforePeriodRaw: Money;
  hasBookingsBeforePeriod: boolean;
}): {
  rows: LedgerDerivedRow[];
} {
  const {
    account,
    bookings,
    hasPeriodFilter,
    balanceBeforePeriodRaw,
    hasBookingsBeforePeriod,
  } = args;
  const context: LedgerDerivationContext = {
    referenceCurrency: args.referenceCurrency,
    negate: shouldNegate(account.type, account.equityAccountSubtype),
    isEquity: account.type === AccountType.EQUITY,
    hasPeriodFilter,
    hasBookingsBeforePeriod,
  };
  const baseBalanceBeforePeriod = context.negate
    ? toMoney(balanceBeforePeriodRaw).neg()
    : toMoney(balanceBeforePeriodRaw);

  const rows = buildLedgerRowsFromBookings({
    account,
    bookings,
    context,
    baseBalanceBeforePeriod,
  });

  return { rows };
}
