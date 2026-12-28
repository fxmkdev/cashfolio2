import type { TransformedFormValues } from "@/components/account-editor/edit-account-modal";
import {
  archiveAccount,
  deleteAccount,
  unarchiveAccount,
  updateAccount,
} from "@/server/accounts";

export type LedgerAccountApi = {
  updateAccount: typeof updateAccount;
  deleteAccount: typeof deleteAccount;
  archiveAccount: typeof archiveAccount;
  unarchiveAccount: typeof unarchiveAccount;
};

export type LedgerAccountMutationState = {
  setAccountEditModalOpened: (opened: boolean) => void;
  setDeletingAccount: (deleting: boolean) => void;
  setArchivingAccount: (archiving: boolean) => void;
};

const defaultAccountApi: LedgerAccountApi = {
  updateAccount,
  deleteAccount,
  archiveAccount,
  unarchiveAccount,
};

export function createLedgerAccountMutationActions(args: {
  accountBookId: string;
  accountId: string;
  invalidate: () => void;
  onAccountDeleted: () => void | Promise<void>;
  state: LedgerAccountMutationState;
  api?: LedgerAccountApi;
}) {
  const api = args.api ?? defaultAccountApi;

  return {
    async handleUpdateAccount(values: TransformedFormValues) {
      if (!values.name) {
        throw new Error("Account name is required to update ledger account.");
      }

      await api.updateAccount({
        data: {
          id: args.accountId,
          accountBookId: args.accountBookId,
          name: values.name,
          nameTranslations: values.nameTranslations,
          assetClassId: values.assetClassId,
          trackingMethod: values.trackingMethod,

          type: values.type,
          equityAccountSubtype: values.equityAccountSubtype,
          groupId: values.groupId,
          sortOrder: values.sortOrder,
          unit: values.unit,
          currency: values.currency,
          cryptocurrency: values.cryptocurrency,
          symbol: values.symbol,
          tradeCurrency: values.tradeCurrency,
          statementImportCsvFormat: values.statementImportCsvFormat,
          isCashAccount: values.isCashAccount,
          openingBalance: values.openingBalance,
        },
      });
      args.state.setAccountEditModalOpened(false);
      args.invalidate();
    },

    async handleArchiveAccount() {
      await api.archiveAccount({
        data: { id: args.accountId, accountBookId: args.accountBookId },
      });
      args.state.setArchivingAccount(false);
      args.invalidate();
    },

    async handleUnarchiveAccount() {
      await api.unarchiveAccount({
        data: { id: args.accountId, accountBookId: args.accountBookId },
      });
      args.invalidate();
    },

    async handleDeleteAccount() {
      await api.deleteAccount({
        data: { id: args.accountId, accountBookId: args.accountBookId },
      });
      args.state.setDeletingAccount(false);
      await args.onAccountDeleted();
      args.invalidate();
    },
  };
}
