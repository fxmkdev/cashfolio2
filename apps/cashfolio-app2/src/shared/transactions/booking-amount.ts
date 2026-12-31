import Decimal from "decimal.js";
import { RESOURCE_LIMITS } from "../resources/resource-limits";
import type { MoneyInput } from "../money";

// Booking.value is DECIMAL(65,30). Only accept plain decimal text on the wire.
export function isBookingAmount(value: unknown): value is string {
  return typeof value === "string" && /^-?\d{1,35}(?:\.\d{1,30})?$/.test(value);
}

export function isPositiveBookingAmount(value: unknown): value is string {
  return (
    isBookingAmount(value) && !value.startsWith("-") && /[1-9]/.test(value)
  );
}

// Each addend can use all 65 digits. Reserve carry digits for the entire sum,
// even when large opposite amounts cancel after a tiny amount was added.
const BookingDecimal = Decimal.clone({
  precision: 65 + Math.ceil(Math.log10(RESOURCE_LIMITS.bookingsPerTransaction)),
});

// A carry-over or account balance is already a SQL sum. Its source row
// count can be as large as PostgreSQL's bigint count (19 decimal digits).
const BalanceDecimal = Decimal.clone({ precision: 65 + 19 });

export function startBalanceTotal() {
  return new BalanceDecimal(0);
}

export function startBookingTotal(count: number) {
  const Exact =
    count <= RESOURCE_LIMITS.bookingsPerTransaction
      ? BookingDecimal
      : Decimal.clone({ precision: 65 + Math.ceil(Math.log10(count)) });
  return new Exact(0);
}

export function sumBookingAmounts(values: readonly MoneyInput[]) {
  let total = startBookingTotal(values.length);
  for (const value of values) total = total.plus(value.toString());
  return total;
}

export function signedBookingAmount({
  debit,
  credit,
}: {
  debit?: string;
  credit?: string;
}) {
  if (debit != null && credit == null && isPositiveBookingAmount(debit))
    return debit;
  if (credit != null && debit == null && isPositiveBookingAmount(credit))
    return `-${credit}`;
  return undefined;
}

export function bookingSides(value: string) {
  const credit = value.startsWith("-");
  return {
    debit: credit || !value ? undefined : value,
    credit: credit ? value.slice(1) : undefined,
  };
}
