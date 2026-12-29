import { useMemo } from "react";
import type { AccountOption } from "@/shared/accounts/account-options";
import {
  getBookingUnitIdentifier,
  isBookingUnitCompatibleWithAccount,
  isBookingValueCompatibleWithAccountType,
} from "@/shared/accounts/account-utils";
import type { RebookingState } from "./page-view.types";

export function useLedgerRebookFlow(args: {
  rebooking: RebookingState | undefined;
  currentAccountId: string;
  accountOptions: AccountOption[];
}) {
  const hasCompleteBookingUnit = useMemo(() => {
    if (!args.rebooking || args.rebooking.bookingUnit.unit == null)
      return false;

    const bookingUnitIdentifier = getBookingUnitIdentifier({
      unit: args.rebooking.bookingUnit.unit,
      currency: args.rebooking.bookingUnit.currency,
      cryptocurrency: args.rebooking.bookingUnit.cryptocurrency,
      symbol: args.rebooking.bookingUnit.symbol,
      tradeCurrency: args.rebooking.bookingUnit.tradeCurrency,
    });

    return bookingUnitIdentifier != null;
  }, [args.rebooking]);

  const rebookTargetAccountOptions = useMemo(() => {
    if (
      !args.rebooking ||
      args.rebooking.bookingUnit.unit == null ||
      !hasCompleteBookingUnit
    ) {
      return [];
    }

    const rebooking = args.rebooking;
    const bookingUnit = {
      ...rebooking.bookingUnit,
      unit: rebooking.bookingUnit.unit!,
    };

    return args.accountOptions
      .filter(
        (option) =>
          option.value !== args.currentAccountId &&
          isBookingUnitCompatibleWithAccount(bookingUnit, option) &&
          isBookingValueCompatibleWithAccountType(
            rebooking.bookingValue,
            option,
          ),
      )
      .toSorted((a, b) => a.label.localeCompare(b.label));
  }, [
    args.accountOptions,
    args.currentAccountId,
    args.rebooking,
    hasCompleteBookingUnit,
  ]);

  return {
    hasCompleteBookingUnit,
    rebookTargetAccountOptions,
  };
}
