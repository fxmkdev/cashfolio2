import { useTranslation } from "react-i18next";
import { Modal } from "@mantine/core";
import { RebookBookingModal } from "@/components/transactions/rebook-booking-modal";
import { ConfirmDeleteModal } from "@/components/dialogs/confirm-delete-modal";
import type { LedgerPageViewProps } from "./page-view.types";
export type LedgerTransactionActionDialogsProps = Pick<
  LedgerPageViewProps,
  | "rebookDialogId"
  | "rebookModalOpened"
  | "isRebookSubmitting"
  | "onCloseRebookModal"
  | "onRebookModalExitTransitionEnd"
  | "rebooking"
  | "onRefreshConstraints"
  | "rebookTargetAccountOptions"
  | "hasCompleteBookingUnit"
  | "onRebookSubmittingChange"
  | "onSubmitRebookBooking"
  | "deletingTransaction"
  | "onCloseDeleteModal"
  | "onConfirmDeleteTransaction"
>;
function RebookDialog({
  rebookDialogId,
  rebookModalOpened,
  isRebookSubmitting,
  onCloseRebookModal,
  onRebookModalExitTransitionEnd,
  rebooking,
  onRefreshConstraints,
  rebookTargetAccountOptions,
  hasCompleteBookingUnit,
  onRebookSubmittingChange,
  onSubmitRebookBooking,
}: Pick<
  LedgerPageViewProps,
  | "rebookDialogId"
  | "rebookModalOpened"
  | "isRebookSubmitting"
  | "onCloseRebookModal"
  | "onRebookModalExitTransitionEnd"
  | "rebooking"
  | "onRefreshConstraints"
  | "rebookTargetAccountOptions"
  | "hasCompleteBookingUnit"
  | "onRebookSubmittingChange"
  | "onSubmitRebookBooking"
>) {
  const { t } = useTranslation("rebook");
  return (
    <Modal
      opened={rebookModalOpened}
      onClose={() => {
        if (isRebookSubmitting) return;
        onCloseRebookModal();
      }}
      title={t("rebook:one")}
      size="md"
      closeOnEscape={!isRebookSubmitting}
      closeOnClickOutside={!isRebookSubmitting}
      withCloseButton={!isRebookSubmitting}
      onExitTransitionEnd={onRebookModalExitTransitionEnd}
    >
      {rebooking && (
        <RebookBookingModal
          key={rebookDialogId}
          onRefreshConstraints={onRefreshConstraints}
          targetAccounts={rebookTargetAccountOptions}
          disabledReason={
            !hasCompleteBookingUnit ? t("rebook:incomplete") : undefined
          }
          onClose={() => {
            if (isRebookSubmitting) return;
            onCloseRebookModal();
          }}
          onSubmittingChange={onRebookSubmittingChange}
          onSubmit={onSubmitRebookBooking}
        />
      )}
    </Modal>
  );
}
function DeleteTransactionDialog({
  onRefreshConstraints,
  deletingTransaction,
  onCloseDeleteModal,
  onConfirmDeleteTransaction,
}: Pick<
  LedgerPageViewProps,
  | "onRefreshConstraints"
  | "deletingTransaction"
  | "onCloseDeleteModal"
  | "onConfirmDeleteTransaction"
>) {
  const { t } = useTranslation("common");
  return (
    <ConfirmDeleteModal
      onRefreshConstraints={onRefreshConstraints}
      opened={!!deletingTransaction}
      onClose={onCloseDeleteModal}
      title={t("deleteTransaction")}
      name={deletingTransaction?.description || t("transactions:untitled")}
      onConfirm={onConfirmDeleteTransaction}
    />
  );
}
export function LedgerTransactionActionDialogs(
  props: LedgerTransactionActionDialogsProps,
) {
  return (
    <>
      <RebookDialog {...props} />
      <DeleteTransactionDialog {...props} />
    </>
  );
}
