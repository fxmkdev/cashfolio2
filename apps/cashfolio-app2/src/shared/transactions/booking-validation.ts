import { AccountType, Unit } from "@/.prisma-client/enums";
import {
  getAccountUnitIdentifier,
  getUnitIdentifier,
  isBookingUnitCompatibleWithAccount,
} from "../accounts/account-utils";
import type { MoneyInput } from "../money";
import { sumBookingAmounts } from "./booking-amount";
import type {
  BookingUnitFields,
  BookingUnitFieldsSource,
} from "./booking-unit-fields";

export function getBookingUnitIssue(booking: Partial<BookingUnitFields>) {
  if (!booking.unit) return "requiredUnit";
  if (booking.unit === Unit.CURRENCY && !booking.currency?.trim())
    return "currencyRequired";
  if (booking.unit === Unit.CRYPTOCURRENCY && !booking.cryptocurrency?.trim())
    return "cryptoRequired";
  if (
    booking.unit === Unit.SECURITY &&
    (!booking.symbol?.trim() || !booking.tradeCurrency?.trim())
  ) {
    return "securityRequired";
  }
  return null;
}

export function hasBookingAccountMismatch(
  booking: Partial<BookingUnitFields>,
  account: BookingUnitFieldsSource & { type: AccountType },
) {
  return (
    account.type === AccountType.BALANCE &&
    (!booking.unit ||
      !getAccountUnitIdentifier(account) ||
      !isBookingUnitCompatibleWithAccount(
        { ...booking, unit: booking.unit },
        account,
      ))
  );
}

export function hasSingleBookingUnit(bookings: readonly BookingUnitFields[]) {
  return new Set(bookings.map(getUnitIdentifier)).size === 1;
}

export function hasBookingImbalance(
  bookings: readonly (BookingUnitFields & { value: MoneyInput })[],
) {
  if (!hasSingleBookingUnit(bookings)) return false;
  return !sumBookingAmounts(bookings.map((booking) => booking.value)).isZero();
}
