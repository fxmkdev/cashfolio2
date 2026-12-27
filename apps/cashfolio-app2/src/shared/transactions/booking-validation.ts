import { Unit } from "@/.prisma-client/enums";
import { getUnitIdentifier } from "../accounts/account-utils";
import { moneyIsZero, moneySum, type MoneyInput } from "../money";
import type { BookingUnitFields } from "./booking-unit-fields";

export function getBookingUnitIssue(booking: Partial<BookingUnitFields>) {
  if (!booking.unit) return "requiredUnit";
  if (booking.unit === Unit.CURRENCY && !booking.currency)
    return "currencyRequired";
  if (booking.unit === Unit.CRYPTOCURRENCY && !booking.cryptocurrency)
    return "cryptoRequired";
  if (
    booking.unit === Unit.SECURITY &&
    (!booking.symbol || !booking.tradeCurrency)
  ) {
    return "securityRequired";
  }
  return null;
}

export function hasSingleBookingUnit(bookings: readonly BookingUnitFields[]) {
  return new Set(bookings.map(getUnitIdentifier)).size === 1;
}

export function hasBookingImbalance(
  bookings: readonly (BookingUnitFields & { value: MoneyInput })[],
) {
  if (!hasSingleBookingUnit(bookings)) return false;
  // Preserve signed addition order. Summing debits and credits separately can round differently.
  return !moneyIsZero(moneySum(bookings.map((booking) => booking.value)));
}
