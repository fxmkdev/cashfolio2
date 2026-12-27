import { useTranslation } from "react-i18next";
import { Button, Group, Modal, Text } from "@mantine/core";
import { IconSquareArrowRight, IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import type { BulkTransactionActionState } from "@/hooks/use-bulk-transaction-actions";
import { ConfirmDeleteModal } from "../dialogs/confirm-delete-modal";
import { RebookBookingModal } from "./rebook-booking-modal";

export function BulkTransactionToolbar({
  actions,
}: {
  actions: BulkTransactionActionState;
}) {
  const { t } = useTranslation("bulkActions");
  if (!actions.selectedCount) return null;
  return (
    <Group mb="sm" gap="sm" role="toolbar" aria-label={t("rowActions")}>
      <Text size="sm" role="status">
        {actions.onRebook
          ? t("selectedBookings", { count: actions.selectedCount })
          : t("selectedTransactions", { count: actions.selectedCount })}
      </Text>
      {actions.onRebook && (
        <Button
          variant="light"
          leftSection={<IconSquareArrowRight size={16} />}
          onClick={actions.onRebook}
        >
          {t("rebook")}
        </Button>
      )}
      <Button
        color="red"
        variant="light"
        leftSection={<IconTrash size={16} />}
        onClick={actions.onDelete}
      >
        {t("delete")}
      </Button>
      <Button variant="subtle" onClick={actions.onClear}>
        {t("common:clearSelection")}
      </Button>
    </Group>
  );
}

export function BulkTransactionDialogs({
  actions,
}: {
  actions: BulkTransactionActionState;
}) {
  const { t } = useTranslation("common");
  const [isRebookSubmitting, setIsRebookSubmitting] = useState(false);
  const rebook =
    actions.dialog?.action === "rebook" ? actions.dialog : undefined;
  const deletion =
    actions.dialog?.action === "delete" ? actions.dialog : undefined;
  return (
    <>
      <ConfirmDeleteModal
        opened={!!deletion && actions.dialogOpened}
        onExitTransitionEnd={actions.onExited}
        onClose={actions.onClose}
        title={t("deleteTransactions")}
        name={t("deleteSelected", {
          count: deletion?.transactionIds.length ?? 0,
        })}
        description={t("deleteConsequences")}
        onConfirm={actions.onConfirmDelete}
        onRefreshConstraints={actions.onRefreshConstraints}
      />
      <Modal
        opened={!!rebook && actions.dialogOpened}
        onExitTransitionEnd={actions.onExited}
        onClose={() => {
          if (!isRebookSubmitting) actions.onClose();
        }}
        title={t("rebook:many")}
        closeOnEscape={!isRebookSubmitting}
        closeOnClickOutside={!isRebookSubmitting}
        withCloseButton={!isRebookSubmitting}
      >
        {rebook && (
          <RebookBookingModal
            description={t("rebook:move", { count: rebook.bookings.length })}
            targetAccounts={actions.targetAccounts}
            disabledReason={
              actions.targetAccounts.length === 0
                ? t("rebook:noCommon")
                : undefined
            }
            onClose={actions.onClose}
            onSubmittingChange={setIsRebookSubmitting}
            onSubmit={actions.onSubmitRebook}
            onRefreshConstraints={actions.onRefreshConstraints}
          />
        )}
      </Modal>
    </>
  );
}
