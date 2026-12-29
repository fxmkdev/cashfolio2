import {
  AccountType,
  EquityAccountSubtype,
  Unit,
} from "@/.prisma-client/enums";
import { isOpeningBalancesAccount } from "./account-utils";
import type { TFunction } from "i18next";

export type AccountOption = {
  label: string;
  archived?: "account" | "category";
  value: string;
  treePath?: string[];
  unit: Unit | null;
  currency?: string | null;
  cryptocurrency?: string | null;
  symbol?: string | null;
  tradeCurrency?: string | null;
  type: AccountType;
  equityAccountSubtype?: EquityAccountSubtype | null;
};

export type AccountOptionSource = {
  id: string;
  name: string;
  groupPathSegments: string[];
  unit: Unit | null;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  type: AccountType;
  equityAccountSubtype: EquityAccountSubtype | null;
};

function accountRoot(
  account: AccountOptionSource,
  t: TFunction<"transactions">,
) {
  if (account.type === AccountType.EQUITY) {
    switch (account.equityAccountSubtype) {
      case EquityAccountSubtype.INCOME:
        return t("income");
      case EquityAccountSubtype.EXPENSE:
        return t("expense");
      case EquityAccountSubtype.GAIN_LOSS:
        return t("gainLoss");
      case EquityAccountSubtype.OPENING_BALANCES:
        return t("opening");
    }
  }
  return t("accounts");
}

function toAccountOption(
  account: AccountOptionSource,
  t: TFunction<"transactions">,
): AccountOption {
  return {
    label: account.name,
    value: account.id,
    treePath: [accountRoot(account, t), ...account.groupPathSegments],
    unit: account.unit,
    currency: account.currency,
    cryptocurrency: account.cryptocurrency,
    symbol: account.symbol,
    tradeCurrency: account.tradeCurrency,
    type: account.type as AccountType,
    equityAccountSubtype:
      account.equityAccountSubtype as EquityAccountSubtype | null,
  };
}

export function createAccountOptions<Account extends AccountOptionSource>(
  accounts: Account[],
  includeAccount: (account: Account) => boolean,
  t: TFunction<"transactions">,
): AccountOption[] {
  return accounts
    .filter(includeAccount)
    .map((account) => toAccountOption(account, t));
}

export function createCorrectionAccountOptions(
  accounts: (AccountOptionSource & { isActive: boolean })[],
  t: TFunction<"transactions">,
): AccountOption[] {
  return accounts
    .filter((account) => !isOpeningBalancesAccount(account))
    .map((account) => {
      const option = toAccountOption(account, t);
      if (!account.isActive) {
        option.archived =
          account.type === AccountType.BALANCE ? "account" : "category";
      }
      return option;
    });
}
