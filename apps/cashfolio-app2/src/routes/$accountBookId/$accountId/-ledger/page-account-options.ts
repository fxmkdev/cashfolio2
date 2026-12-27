import { useTranslation } from "react-i18next";
import { useMemo } from "react";
import { AccountType, Unit } from "@/.prisma-client/enums";
import type { AccountOption } from "@/shared/accounts/account-options";
import { createAccountOptions } from "@/shared/accounts/account-options";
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
  editingTransactionData: EditingTransactionData;
  editingSimpleInitialValues: { counterAccountId: string } | undefined;
}) {
  const { t } = useTranslation("transactions");
  const allAccountOptions = useMemo<AccountOption[]>(
    () =>
      createAccountOptions(
        args.accounts,
        (account) => !isOpeningBalancesAccount(account),
        t,
      ),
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
    if (!args.editingTransactionData) return accountOptions;

    const selectedAccountIds = new Set([
      args.account.id,
      ...(args.editingTransactionData.bookings ?? [])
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
    args.account.id,
    args.accounts,
    args.editingTransactionData,
    t,
  ]);

  const currentSimpleUnitIdentifier = useMemo(
    () => getSimpleTransactionUnitIdentifier(args.account),
    [args.account],
  );

  const simpleCounterAccountOptions = useMemo<AccountOption[]>(
    () =>
      createAccountOptions(
        args.accounts,
        (candidate) =>
          candidate.isActive &&
          candidate.id !== args.account.id &&
          !isOpeningBalancesAccount(candidate) &&
          (candidate.type === AccountType.EQUITY ||
            (candidate.type === AccountType.BALANCE &&
              currentSimpleUnitIdentifier !== null &&
              getSimpleTransactionUnitIdentifier({
                unit: candidate.unit,
                currency: candidate.currency,
                cryptocurrency: candidate.cryptocurrency,
                symbol: candidate.symbol,
                tradeCurrency: candidate.tradeCurrency,
              }) === currentSimpleUnitIdentifier)),
        t,
      ),
    [args.account.id, args.accounts, currentSimpleUnitIdentifier, t],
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
    if (!args.editingSimpleInitialValues) return simpleCounterAccountOptions;

    const selectedCounterAccountId =
      args.editingSimpleInitialValues.counterAccountId;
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

    return [selectedCounterAccount, ...simpleCounterAccountOptions];
  }, [
    allAccountOptions,
    args.editingSimpleInitialValues,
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
