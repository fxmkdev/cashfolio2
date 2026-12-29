import { useMemo } from "react";
import type { AccountOption } from "@/shared/accounts/account-options";
import {
  getRebookTargets,
  type RebookSource,
} from "@/shared/transactions/rebook-targets";

export function useRebookTargets({
  rebooking,
  currentAccountId,
  accountOptions,
}: {
  rebooking: RebookSource | undefined;
  currentAccountId: string | undefined;
  accountOptions: AccountOption[];
}) {
  return useMemo(() => {
    if (!rebooking || !currentAccountId) {
      return { hasCompleteBookingUnit: false, rebookTargetAccountOptions: [] };
    }
    return getRebookTargets({
      bookings: [
        { ...rebooking.bookingUnit, bookingValue: rebooking.bookingValue },
      ],
      currentAccountId,
      accountOptions,
    });
  }, [rebooking, currentAccountId, accountOptions]);
}
