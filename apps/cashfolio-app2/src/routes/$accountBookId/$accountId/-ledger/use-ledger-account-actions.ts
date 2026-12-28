import { useMemo, useState } from "react";
import { AccountType, type EquityAccountSubtype } from "@/.prisma-client/enums";
import { createAccountInitialValues } from "@/components/account-editor/edit-account-modal";
import { useUnarchiveMutation } from "@/hooks/use-unarchive-mutation";
import { getAccountManagementContext } from "@/shared/accounts/account-presentation";
import {
  getSystemManagedAccountSubtypeMessage,
  isSystemManagedEquitySubtype,
} from "@/shared/accounts/system-managed-equity-subtypes";
import { createLedgerAccountMutationActions } from "./account-mutation-actions";
import type {
  LedgerPageViewProps,
  LedgerPageLoaderData,
} from "./page-view.types";

export type OnLedgerAccountDeleted = (args: {
  tab: LedgerPageViewProps["backTab"];
  mode: "active" | "archived";
}) => void | Promise<void>;

export function useLedgerAccountActions(args: {
  accountBookId: string;
  loaderData: Pick<LedgerPageLoaderData, "account" | "accountTreeRow">;
  invalidate: () => void;
  onRefreshConstraints: () => Promise<void>;
  dismissTransaction: () => void;
  onAccountDeleted: OnLedgerAccountDeleted;
}) {
  const { account, accountTreeRow } = args.loaderData;
  const [accountEditModalOpened, setAccountEditModalOpened] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [archivingAccount, setArchivingAccount] = useState(false);

  const backTab = (
    account.type === AccountType.EQUITY && account.equityAccountSubtype
      ? `EQUITY-${account.equityAccountSubtype}`
      : account.type
  ) as "BALANCE" | `EQUITY-${EquityAccountSubtype}`;
  const accountActions = createLedgerAccountMutationActions({
    accountBookId: args.accountBookId,
    accountId: account.id,
    invalidate: args.invalidate,
    onAccountDeleted: () =>
      args.onAccountDeleted({
        tab: backTab,
        mode: account.isActive ? "active" : "archived",
      }),
    state: {
      setAccountEditModalOpened,
      setDeletingAccount,
      setArchivingAccount,
    },
  });
  const systemManagedAccountDisabledReason = isSystemManagedEquitySubtype(
    account.equityAccountSubtype,
  )
    ? getSystemManagedAccountSubtypeMessage(account.equityAccountSubtype)
    : undefined;
  const accountEditInitialValues = useMemo(
    () => createAccountInitialValues(accountTreeRow),
    [accountTreeRow],
  );
  const accountArchiveDisabledReason =
    systemManagedAccountDisabledReason ?? accountTreeRow.archiveDisabledReason;
  const accountUnarchiveDisabledReason =
    systemManagedAccountDisabledReason ??
    accountTreeRow.unarchiveDisabledReason;
  const accountDeleteDisabledReason =
    systemManagedAccountDisabledReason ?? accountTreeRow.deleteDisabledReason;
  const unarchiveRecovery = useUnarchiveMutation({
    scopeKey: `${args.accountBookId}:${account.id}`,
    onUnarchive: accountActions.handleUnarchiveAccount,
    accountContext: getAccountManagementContext(account),
    onRefreshConstraints: args.onRefreshConstraints,
    isEligible: (target) =>
      target.id === account.id &&
      !systemManagedAccountDisabledReason &&
      accountTreeRow.unarchivable,
  });

  function openDialog(open: (opened: boolean) => void) {
    args.dismissTransaction();
    open(true);
  }

  return {
    backTab,
    unarchiveRecovery,
    accountEditModalOpened,
    accountEditInitialValues,
    accountEditDisabledReason: systemManagedAccountDisabledReason,
    deletingAccount: deletingAccount
      ? { id: account.id, name: account.name }
      : undefined,
    archivingAccount: archivingAccount
      ? { id: account.id, name: account.name }
      : undefined,
    accountArchivable:
      !systemManagedAccountDisabledReason && accountTreeRow.archivable,
    accountArchiveLabel: accountArchiveDisabledReason ?? "Archive",
    accountUnarchivable:
      !systemManagedAccountDisabledReason && accountTreeRow.unarchivable,
    accountUnarchiveLabel: accountUnarchiveDisabledReason ?? "Unarchive",
    accountDeletable:
      !systemManagedAccountDisabledReason && accountTreeRow.deletable,
    accountDeleteLabel: accountDeleteDisabledReason ?? "Delete",

    onOpenAccountEdit: () => openDialog(setAccountEditModalOpened),
    onCloseAccountEdit: () => setAccountEditModalOpened(false),
    onSubmitUpdateAccount: accountActions.handleUpdateAccount,
    onOpenArchiveAccount: () => openDialog(setArchivingAccount),
    onCloseArchiveAccount: () => setArchivingAccount(false),
    onConfirmArchiveAccount: accountActions.handleArchiveAccount,
    onUnarchiveAccount: () =>
      unarchiveRecovery.unarchive({
        id: account.id,
        name: account.name,
        nodeType: "account",
      }),
    onOpenDeleteAccount: () => openDialog(setDeletingAccount),
    onCloseDeleteAccount: () => setDeletingAccount(false),
    onConfirmDeleteAccount: accountActions.handleDeleteAccount,
  };
}
