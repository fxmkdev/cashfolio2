import type { Unit } from "@/.prisma-client/enums";
import type { AccountOption } from "../accounts/account-options";
import {
  getBookingUnitIdentifier,
  isBookingUnitCompatibleWithAccount,
  isBookingValueCompatibleWithAccountType,
  isOpeningBalancesAccount,
} from "../accounts/account-utils";
import type { BookingUnitFieldsSource } from "./booking-unit-fields";

export type RebookSource = {
  bookingId: string;
  transactionId: string;
  bookingValue: number;
  bookingUnit: Required<BookingUnitFieldsSource>;
};

export type RebookBooking = Required<BookingUnitFieldsSource> & {
  bookingValue: number;
};

function hasCompleteUnit(
  booking: RebookBooking,
): booking is RebookBooking & { unit: Unit } {
  return (
    booking.unit !== null &&
    getBookingUnitIdentifier({ ...booking, unit: booking.unit }) !== null
  );
}

export function getRebookTargets({
  bookings,
  currentAccountId,
  accountOptions,
}: {
  bookings: RebookBooking[];
  currentAccountId: string;
  accountOptions: AccountOption[];
}) {
  if (bookings.length === 0 || !bookings.every(hasCompleteUnit)) {
    return { hasCompleteBookingUnit: false, rebookTargetAccountOptions: [] };
  }

  const rebookTargetAccountOptions = accountOptions
    .filter(
      (account) =>
        account.value !== currentAccountId &&
        !isOpeningBalancesAccount(account) &&
        bookings.every(
          (booking) =>
            isBookingUnitCompatibleWithAccount(booking, account) &&
            isBookingValueCompatibleWithAccountType(
              booking.bookingValue,
              account,
            ),
        ),
    )
    .toSorted((a, b) => a.label.localeCompare(b.label));

  return { hasCompleteBookingUnit: true, rebookTargetAccountOptions };
}
