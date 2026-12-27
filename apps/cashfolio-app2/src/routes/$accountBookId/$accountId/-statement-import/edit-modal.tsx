import { useTranslation } from "react-i18next";
import { Modal } from "@mantine/core";
import type { AccountOption } from "@/shared/accounts/account-options";
import { EditTransactionModal } from "@/components/transaction-editor/edit-transaction-modal";
import type { AccountBookUnitUsage } from "@/shared/accounts/account-book-unit-usage";
import type { LedgerAccount } from "../-ledger/page-types";
import type { TransactionMutationValues } from "@/shared/transactions/transaction-input";
import {
  toStatementImportEditInitialValues,
  type StatementImportDraft,
} from "./index";

export function StatementImportEditModal({
  account,
  accountBookStartDate,
  accountOptions,
  editingDraft,
  isEditSubmitting,
  unitUsage,
  onClose,
  onSaveDraft,
  onSubmittingChange,
  onDirtyChange,
}: {
  account: LedgerAccount;
  accountBookStartDate: Date;
  accountOptions: AccountOption[];
  editingDraft: StatementImportDraft | undefined;
  isEditSubmitting: boolean;
  unitUsage: AccountBookUnitUsage;
  onClose: () => void;
  onSaveDraft: (values: TransactionMutationValues) => Promise<void>;
  onSubmittingChange: (isSubmitting: boolean) => void;
  onDirtyChange: (isDirty: boolean) => void;
}) {
  const { t } = useTranslation("statement");
  return (
    <Modal
      opened={!!editingDraft}
      onClose={onClose}
      title={t("edit")}
      size="100%"
      closeOnEscape={!isEditSubmitting}
      closeOnClickOutside={!isEditSubmitting}
      withCloseButton={!isEditSubmitting}
    >
      {editingDraft ? (
        <EditTransactionModal
          initialValues={toStatementImportEditInitialValues(editingDraft)}
          submitLabel={t("saveDraft")}
          accounts={accountOptions}
          currentAccountId={account.id}
          accountBookStartDate={accountBookStartDate}
          unitUsage={unitUsage}
          onClose={onClose}
          onSubmittingChange={onSubmittingChange}
          onDirtyChange={onDirtyChange}
          onSubmit={onSaveDraft}
        />
      ) : null}
    </Modal>
  );
}
