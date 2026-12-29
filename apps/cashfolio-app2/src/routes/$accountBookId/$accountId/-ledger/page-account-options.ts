import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import { AccountType, Unit } from "@/.prisma-client/enums";
import {
  type AccountOption,
  createAccountOptions,
  createCorrectionAccountOptions,
} from "@/shared/accounts/account-options";
import {
  getSimpleTransactionUnitIdentifier,
  isOpeningBalancesAccount,
} from "@/shared/accounts/account-utils";
import {
  createCurrentAccountLabel,
  getSimpleTransactionDisabledReason,
} from "./page-data";
import type { LedgerAccount, LedgerAccountOptionSource } from "./page-types";

type EditingTransactionData =
  | {
      bookings?: { account?: string | null }[];
    }
  | undefined;

export function useLedgerAccountOptions(args: {
  account: LedgerAccount;
  accounts: LedgerAccountOptionSource[];
  isEditing: boolean;
  createSplitInitialValues: EditingTransactionData;
  createSimpleInitialValues: { counterAccountId: string } | undefined;
}) {
  const { t } = useTranslation("transactions");
  const allAccountOptions = useMemo<AccountOption[]>(
    () => createCorrectionAccountOptions(args.accounts, t),
    [args.accounts, t],
  );

  const accountOptions = useMemo<AccountOption[]>(
    () =>
      createAccountOptions(
        args.accounts,
        (account) => account.isActive && !isOpeningBalancesAccount(account),
        t,
      ),
    [args.accounts, t],
  );

  const editAccountOptions = useMemo<AccountOption[]>(() => {
    if (args.isEditing) return allAccountOptions;
    if (!args.createSplitInitialValues) return accountOptions;

    const selectedAccountIds = new Set([
      args.account.id,
      ...(args.createSplitInitialValues.bookings ?? [])
        .map((booking) => booking.account)
        .filter((id): id is string => Boolean(id)),
    ]);

    return createAccountOptions(
      args.accounts,
      (account) =>
        !isOpeningBalancesAccount(account) &&
        (account.isActive || selectedAccountIds.has(account.id)),
      t,
    );
  }, [
    accountOptions,
    allAccountOptions,
    args.isEditing,
    args.account.id,
    args.accounts,
    args.createSplitInitialValues,
    t,
  ]);

  const currentSimpleUnitIdentifier = useMemo(
    () => getSimpleTransactionUnitIdentifier(args.account),
    [args.account],
  );

  const allCounterAccountOptions = useMemo(
    () =>
      allAccountOptions.filter(
        (candidate) =>
          candidate.value !== args.account.id &&
          (candidate.type === AccountType.EQUITY ||
            (candidate.type === AccountType.BALANCE &&
              currentSimpleUnitIdentifier !== null &&
              getSimpleTransactionUnitIdentifier(candidate) ===
                currentSimpleUnitIdentifier)),
      ),
    [args.account.id, allAccountOptions, currentSimpleUnitIdentifier],
  );
  const simpleCounterAccountOptions = useMemo(
    () => allCounterAccountOptions.filter((option) => !option.archived),
    [allCounterAccountOptions],
  );

  const currentAccountLabel = useMemo(
    () => createCurrentAccountLabel(args.account),
    [args.account],
  );

  const currentAccountOption = useMemo<AccountOption>(
    () => ({
      label: currentAccountLabel,
      value: args.account.id,
      unit: args.account.unit as Unit,
      currency: args.account.currency ?? undefined,
      cryptocurrency: args.account.cryptocurrency ?? undefined,
      symbol: args.account.symbol ?? undefined,
      tradeCurrency: args.account.tradeCurrency ?? undefined,
      type: args.account.type,
      equityAccountSubtype: args.account.equityAccountSubtype,
    }),
    [args.account, currentAccountLabel],
  );

  const editSimpleCounterAccountOptions = useMemo<AccountOption[]>(() => {
    if (args.isEditing) return allCounterAccountOptions;
    if (!args.createSimpleInitialValues) return simpleCounterAccountOptions;

    const selectedCounterAccountId =
      args.createSimpleInitialValues.counterAccountId;
    if (
      simpleCounterAccountOptions.some(
        (option) => option.value === selectedCounterAccountId,
      )
    ) {
      return simpleCounterAccountOptions;
    }

    const selectedCounterAccount = allAccountOptions.find(
      (option) => option.value === selectedCounterAccountId,
    );
    if (!selectedCounterAccount) return simpleCounterAccountOptions;

    // Preserve an existing copied value without exposing archive browsing on creation.
    return [
      { ...selectedCounterAccount, archived: undefined },
      ...simpleCounterAccountOptions,
    ];
  }, [
    allAccountOptions,
    allCounterAccountOptions,
    args.isEditing,
    args.createSimpleInitialValues,
    simpleCounterAccountOptions,
  ]);

  const simpleTransactionDisabledReason = getSimpleTransactionDisabledReason(
    t,
    {
      account: args.account,
      currentSimpleUnitIdentifier,
      simpleCounterAccountOptionsLength: simpleCounterAccountOptions.length,
    },
  );

  return {
    allAccountOptions,
    accountOptions,
    editAccountOptions,
    currentSimpleUnitIdentifier,
    simpleCounterAccountOptions,
    currentAccountLabel,
    currentAccountOption,
    editSimpleCounterAccountOptions,
    simpleTransactionDisabledReason,
  };
}
