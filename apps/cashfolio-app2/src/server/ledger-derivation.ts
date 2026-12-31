import { bookingAmounts } from "./booking-presentation";
import { isReferenceCurrencyUnit } from "@/shared/units/reference-currency-display";
import { startBalanceTotal } from "@/shared/transactions/booking-amount";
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

function createRunningBalance(
  {
    isEquity,
    hasPeriodFilter,
    referenceCurrency,
    negate,
  }: LedgerDerivationContext,
  carry: Money,
) {
  let native = startBalanceTotal();
  let hasConversion = false;
  if (!isEquity && hasPeriodFilter) native = native.plus(carry);
  let reference: Money | null = toMoney(0);

  return (booking: LedgerDerivedBooking) => {
    if (isEquity) {
      if (
        !hasPeriodFilter ||
        reference == null ||
        booking.valueInReferenceCurrency == null
      ) {
        reference = null;
        return { balance: null };
      }
      const amount = booking.valueInReferenceCurrency;
      reference = moneyAdd(reference, negate ? amount.neg() : amount);
      // A converted posting contributes to every subsequent balance.
      hasConversion ||= !isReferenceCurrencyUnit({
        unit: booking.unit,
        currency: booking.currency,
        referenceCurrency,
      });
      if (hasConversion) return { balance: toMoneyNumber(reference) };
    }
    native = native.plus(negate ? booking.value.neg() : booking.value);
    return {
      balance: toMoneyNumber(native),
      exactBalance: native.toFixed(),
    };
  };
}

function buildLedgerRowsFromBookings(args: {
  account: LedgerDerivedAccount;
  bookings: LedgerDerivedBooking[];
  context: LedgerDerivationContext;
  baseBalanceBeforePeriod: Money;
}): LedgerDerivedRow[] {
  const { account, bookings, context, baseBalanceBeforePeriod } = args;
  const { isEquity, hasPeriodFilter, hasBookingsBeforePeriod } = context;
  const nextBalance = createRunningBalance(context, baseBalanceBeforePeriod);
  const rows: LedgerDerivedRow[] = bookings.map((booking) => {
    return {
      id: booking.id,
      transactionId: booking.transactionId,
      ...bookingAmounts(booking),
      ...nextBalance(booking),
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
      isVirtualCarryOver: false,
    } satisfies LedgerDerivedRow;
  });

  rows.reverse();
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
