import type { TFunction } from "i18next";
import {
  AccountType,
  type EquityAccountSubtype,
  Unit,
} from "@/.prisma-client/enums";
import {
  getSimpleTransactionUnitIdentifier,
  isOpeningBalancesAccount,
} from "@/shared/accounts/account-utils";
import type { StatementImportCsvFormat } from "@/shared/statement-import-csv-format";

export function getStatementImportDisabledReason(account: {
  type: AccountType;
  unit: Unit | null;
  currency: string | null;
  cryptocurrency: string | null;
  symbol: string | null;
  tradeCurrency: string | null;
  statementImportCsvFormat?: StatementImportCsvFormat | null;
}): ImportDisabledReason | null {
  if (account.type !== AccountType.BALANCE) {
    return "onlyAccounts";
  }

  if (!getSimpleTransactionUnitIdentifier(account)) {
    return "incomplete";
  }

  if (!account.statementImportCsvFormat) {
    return "noFormat";
  }

  return null;
}

export function shouldIncludeStatementImportAccountOption(
  account: {
    id: string;
    isActive: boolean;
    type: AccountType;
    equityAccountSubtype?: EquityAccountSubtype | null;
  },
  currentAccountId: string,
): boolean {
  return (
    !isOpeningBalancesAccount(account) &&
    (account.isActive || account.id === currentAccountId)
  );
}

export type ImportDisabledReason = "onlyAccounts" | "incomplete" | "noFormat";
export function importDisabledMessage(
  reason: ImportDisabledReason,
  t: TFunction<"statement">,
) {
  switch (reason) {
    case "onlyAccounts":
      return t("statement:onlyAccounts");
    case "incomplete":
      return t("statement:incomplete");
    case "noFormat":
      return t("statement:noFormat");
  }
}
