import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import { isOpeningBalancesAccount } from "@/shared/accounts/account-utils";
import { useRebookTargets } from "@/hooks/use-rebook-targets";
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

  const { hasCompleteBookingUnit, rebookTargetAccountOptions } =
    useRebookTargets({
      rebooking: args.rebooking,
      currentAccountId: args.rebooking?.currentAccountId,
      accountOptions: editAccountOptions,
    });

  return {
    activeAccountOptions,
    editAccountOptions,
    hasCompleteBookingUnit,
    rebookTargetAccountOptions,
  };
}
