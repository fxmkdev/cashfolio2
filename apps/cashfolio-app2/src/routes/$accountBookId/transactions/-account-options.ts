import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import type { AccountOption } from "@/shared/accounts/account-options";
import {
  getBookingUnitIdentifier,
  isBookingUnitCompatibleWithAccount,
  isBookingValueCompatibleWithAccountType,
  isOpeningBalancesAccount,
} from "@/shared/accounts/account-utils";
import { createAccountOptions } from "@/shared/accounts/account-options";
import type { RebookingState } from "./-page-view";
import type { TransactionsAccountOptionSource } from "./-page-types";

type EditingTransactionData =
  | {
      bookings?: { account?: string | null }[];
    }
  | undefined;

export function useTransactionsAccountOptions(args: {
  accounts: TransactionsAccountOptionSource[];
  editingTransactionData: EditingTransactionData;
  rebooking: RebookingState | undefined;
}) {
  const { t } = useTranslation("transactions");
  const activeAccountOptions = useMemo<AccountOption[]>(
    () =>
      createAccountOptions(
        args.accounts,
        (account) => account.isActive && !isOpeningBalancesAccount(account),
        t,
      ),
    [args.accounts, t],
  );

  const editAccountOptions = useMemo<AccountOption[]>(() => {
    if (!args.editingTransactionData) return activeAccountOptions;

    const selectedAccountIds = new Set(
      (args.editingTransactionData.bookings ?? [])
        .map((booking) => booking.account)
        .filter((id): id is string => Boolean(id)),
    );

    return createAccountOptions(
      args.accounts,
      (account) =>
        !isOpeningBalancesAccount(account) &&
        (account.isActive || selectedAccountIds.has(account.id)),
      t,
    );
  }, [activeAccountOptions, args.accounts, args.editingTransactionData, t]);

  const hasCompleteBookingUnit = useMemo(() => {
    if (!args.rebooking || args.rebooking.bookingUnit.unit == null) {
      return false;
    }

    return (
      getBookingUnitIdentifier({
        unit: args.rebooking.bookingUnit.unit,
        currency: args.rebooking.bookingUnit.currency,
        cryptocurrency: args.rebooking.bookingUnit.cryptocurrency,
        symbol: args.rebooking.bookingUnit.symbol,
        tradeCurrency: args.rebooking.bookingUnit.tradeCurrency,
      }) != null
    );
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
      unit: rebooking.bookingUnit.unit,
    } as {
      unit: NonNullable<RebookingState["bookingUnit"]["unit"]>;
      currency: string | null;
      cryptocurrency: string | null;
      symbol: string | null;
      tradeCurrency: string | null;
    };

    const eligibleAccountIds = new Set(
      args.accounts
        .filter(
          (candidate) =>
            candidate.isActive &&
            candidate.id !== rebooking.currentAccountId &&
            isBookingUnitCompatibleWithAccount(bookingUnit, candidate) &&
            isBookingValueCompatibleWithAccountType(
              rebooking.bookingValue,
              candidate,
            ),
        )
        .map((candidate) => candidate.id),
    );

    return activeAccountOptions
      .filter((option) => eligibleAccountIds.has(option.value))
      .toSorted((a, b) => a.label.localeCompare(b.label));
  }, [
    activeAccountOptions,
    args.accounts,
    args.rebooking,
    hasCompleteBookingUnit,
  ]);

  return {
    activeAccountOptions,
    editAccountOptions,
    hasCompleteBookingUnit,
    rebookTargetAccountOptions,
  };
}
