import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import {
  getBookingUnitIdentifier,
  isBookingUnitCompatibleWithAccount,
  isBookingValueCompatibleWithAccountType,
  isOpeningBalancesAccount,
} from "@/shared/accounts/account-utils";
import {
  type AccountOption,
  createAccountOptions,
  createCorrectionAccountOptions,
} from "@/shared/accounts/account-options";
import type { RebookingState } from "./-page-view";
import type { TransactionsAccountOptionSource } from "./-page-types";

type CreateTransactionInitialValues =
  | {
      bookings?: { account?: string | null }[];
    }
  | undefined;

export function useTransactionsAccountOptions(args: {
  accounts: TransactionsAccountOptionSource[];
  createTransactionInitialValues: CreateTransactionInitialValues;
  rebooking: RebookingState | undefined;
}) {
  const { t } = useTranslation("transactions");
  const editAccountOptions = useMemo(
    () => createCorrectionAccountOptions(args.accounts, t),
    [args.accounts, t],
  );
  const activeAccountOptions = useMemo<AccountOption[]>(() => {
    const selectedAccountIds = new Set(
      args.createTransactionInitialValues?.bookings?.map(
        (booking) => booking.account,
      ),
    );
    return createAccountOptions(
      args.accounts,
      (account) =>
        !isOpeningBalancesAccount(account) &&
        (account.isActive || selectedAccountIds.has(account.id)),
      t,
    );
  }, [args.accounts, args.createTransactionInitialValues, t]);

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

    return editAccountOptions
      .filter(
        (option) =>
          option.value !== rebooking.currentAccountId &&
          isBookingUnitCompatibleWithAccount(bookingUnit, option) &&
          isBookingValueCompatibleWithAccountType(
            rebooking.bookingValue,
            option,
          ),
      )
      .toSorted((a, b) => a.label.localeCompare(b.label));
  }, [editAccountOptions, args.rebooking, hasCompleteBookingUnit]);

  return {
    activeAccountOptions,
    editAccountOptions,
    hasCompleteBookingUnit,
    rebookTargetAccountOptions,
  };
}
