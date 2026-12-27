import { useBookColumns, useCanEditBook } from "@/components/book-role";
import { useTransactionRows } from "@/components/transactions/use-transaction-rows";
import { useTranslation } from "react-i18next";
import {
  BulkTransactionToolbar,
  BulkTransactionDialogs,
} from "@/components/transactions/bulk-transaction-actions";
import type { BulkTransactionActions } from "@/hooks/use-bulk-transaction-actions";
import { Button, Group, Modal, Title } from "@mantine/core";
import { IconBolt } from "@tabler/icons-react";
import type { AgGridReactProps } from "ag-grid-react";
import { ConfirmDeleteModal } from "@/components/dialogs/confirm-delete-modal";
import {
  TransactionsGrid,
  type TransactionsGridProps,
} from "./-details/transactions-grid";
import type { TransactionActions } from "./-details/booking-details";
import type { AccountOption } from "@/shared/accounts/account-options";
import {
  EditTransactionModal,
  type BookingValues,
} from "@/components/transaction-editor/edit-transaction-modal";
import { getTransactionCreateDialogText } from "@/components/transactions/transaction-create-dialog-text";
import {
  RebookBookingModal,
  type RebookTargetOption,
} from "@/components/transactions/rebook-booking-modal";
import { PageShell } from "@/components/layout/page-shell";
import { TopPageHeader } from "@/components/layout/top-page-header";
import type { ReactNode } from "react";
import type { Unit } from "@/.prisma-client/enums";
import type { TransactionsBookingRow, TransactionsRow } from "./-page-types";

export type TransactionBookingInput = {
  date: string;
  accountId: string;
  description: string;
  unit: Unit;
  currency?: string;
  cryptocurrency?: string;
  symbol?: string;
  tradeCurrency?: string;
  value: number;
};

export type TransactionMutationValues = {
  description: string;
  bookings: TransactionBookingInput[];
};

export type RebookingState = {
  bookingId: string;
  transactionId: string;
  currentAccountId: string;
  bookingValue: number;
  bookingUnit: {
    unit: Unit | null;
    currency: string | null;
    cryptocurrency: string | null;
    symbol: string | null;
    tradeCurrency: string | null;
  };
};

export type TransactionsPageViewProps = TransactionActions & {
  bulkActions?: BulkTransactionActions<TransactionsRow>;
  accountBookId: string;
  onRefreshConstraints?: () => Promise<void>;
  rows: TransactionsRow[];
  columnDefs: NonNullable<AgGridReactProps<TransactionsRow>["columnDefs"]>;
  detailColumnDefs: NonNullable<
    AgGridReactProps<TransactionsBookingRow>["columnDefs"]
  >;
  accountBookStartDate: Date;
  createModalOpened: boolean;
  editModalOpened: boolean;
  isCreateSubmitting: boolean;
  isEditSubmitting: boolean;
  isRebookSubmitting: boolean;
  createTransactionInitialValues?: {
    description?: string;
    bookings?: Omit<BookingValues, "key">[];
  };
  editingTransactionData?: {
    id: string;
    description?: string;
    bookings?: Omit<BookingValues, "key">[];
  };
  deletingTransaction?: { id: string; description: string };
  rebooking?: RebookingState;
  rebookModalOpened: boolean;
  hasCompleteBookingUnit: boolean;
  accountOptions: AccountOption[];
  editAccountOptions: AccountOption[];
  rebookTargetAccountOptions: RebookTargetOption[];
  periodFilterControls?: ReactNode;
  scopeKey: string;
  navigationTransactionId?: string;
  resolveScrollTarget: TransactionsGridProps["resolveScrollTarget"];
  onAddTransactionClick: () => void;
  onCloseCreateModal: () => void;
  onCreateSubmittingChange: (isSubmitting: boolean) => void;
  onSubmitCreateTransaction: (
    values: TransactionMutationValues,
  ) => Promise<void>;
  onCloseEditModal: () => void;
  onEditSubmittingChange: (isSubmitting: boolean) => void;
  onEditModalExitTransitionEnd: () => void;
  onSubmitUpdateTransaction: (
    values: TransactionMutationValues,
  ) => Promise<void>;
  onCloseRebookModal: () => void;
  onRebookSubmittingChange: (isSubmitting: boolean) => void;
  onRebookModalExitTransitionEnd: () => void;
  onSubmitRebookBooking: (values: { targetAccountId: string }) => Promise<void>;
  onCloseDeleteModal: () => void;
  onConfirmDeleteTransaction: () => Promise<void>;
};

export function TransactionsPageView({
  onRefreshConstraints,
  bulkActions: editActions,
  rows: sourceRows,
  columnDefs,
  detailColumnDefs,
  accountBookStartDate,
  createModalOpened,
  editModalOpened,
  isCreateSubmitting,
  isEditSubmitting,
  isRebookSubmitting,
  createTransactionInitialValues,
  editingTransactionData,
  deletingTransaction,
  rebooking,
  rebookModalOpened,
  hasCompleteBookingUnit,
  accountOptions,
  editAccountOptions,
  rebookTargetAccountOptions,
  periodFilterControls,
  scopeKey,
  navigationTransactionId,
  resolveScrollTarget,
  onAddTransactionClick,
  onCloseCreateModal,
  onCreateSubmittingChange,
  onSubmitCreateTransaction,
  onCloseEditModal,
  onEditSubmittingChange,
  onEditModalExitTransitionEnd,
  onSubmitUpdateTransaction,
  onCloseRebookModal,
  onRebookSubmittingChange,
  onRebookModalExitTransitionEnd,
  onSubmitRebookBooking,
  onCloseDeleteModal,
  onConfirmDeleteTransaction,
  onEditClick,
  onCopyClick,
  onDeleteClick,
}: TransactionsPageViewProps) {
  const canEdit = useCanEditBook();
  const bulkActions = canEdit ? editActions : undefined;
  const rows = useTransactionRows(sourceRows);
  const { t } = useTranslation("common");
  const { t: translateTransaction } = useTranslation("transactions");
  const createDialogText = getTransactionCreateDialogText(
    translateTransaction,
    !!createTransactionInitialValues,
  );

  return (
    <PageShell>
      <TopPageHeader
        heading={<Title order={2}>{t("navigation:transactions")}</Title>}
        actions={
          <Group gap="sm">
            {periodFilterControls}
            {canEdit && (
              <Button
                leftSection={<IconBolt size={16} />}
                onClick={onAddTransactionClick}
              >
                {t("transactions:addTransaction")}
              </Button>
            )}
          </Group>
        }
      />

      {bulkActions && <BulkTransactionToolbar actions={bulkActions} />}

      <TransactionsGrid
        onEditClick={onEditClick}
        onCopyClick={onCopyClick}
        onDeleteClick={onDeleteClick}
        rows={rows}
        columnDefs={columnDefs}
        detailColumnDefs={useBookColumns(detailColumnDefs)}
        bulkActions={bulkActions}
        scopeKey={scopeKey}
        navigationTransactionId={navigationTransactionId}
        resolveScrollTarget={resolveScrollTarget}
        mutationDialogOpened={
          createModalOpened ||
          editModalOpened ||
          rebookModalOpened ||
          !!deletingTransaction ||
          !!bulkActions?.dialogOpened
        }
      />

      {bulkActions && <BulkTransactionDialogs actions={bulkActions} />}

      {canEdit && (
        <>
          <Modal
            opened={createModalOpened}
            onClose={() => {
              if (isCreateSubmitting) return;
              onCloseCreateModal();
            }}
            title={createDialogText.title}
            size="100%"
            closeOnEscape={!isCreateSubmitting}
            closeOnClickOutside={!isCreateSubmitting}
            withCloseButton={!isCreateSubmitting}
          >
            <EditTransactionModal
              onRefreshConstraints={onRefreshConstraints}
              initialValues={createTransactionInitialValues}
              autoFocusDate={!!createTransactionInitialValues}
              submitLabel={createDialogText.submitLabel}
              accounts={accountOptions}
              accountBookStartDate={accountBookStartDate}
              onClose={() => {
                if (isCreateSubmitting) return;
                onCloseCreateModal();
              }}
              onSubmittingChange={onCreateSubmittingChange}
              onSubmit={onSubmitCreateTransaction}
            />
          </Modal>

          <Modal
            opened={editModalOpened}
            onClose={() => {
              if (isEditSubmitting) return;
              onCloseEditModal();
            }}
            title={t("transactions:edit")}
            size="100%"
            closeOnEscape={!isEditSubmitting}
            closeOnClickOutside={!isEditSubmitting}
            withCloseButton={!isEditSubmitting}
            onExitTransitionEnd={onEditModalExitTransitionEnd}
          >
            {editingTransactionData ? (
              <EditTransactionModal
                onRefreshConstraints={onRefreshConstraints}
                initialValues={editingTransactionData}
                accounts={editAccountOptions}
                accountBookStartDate={accountBookStartDate}
                onClose={() => {
                  if (isEditSubmitting) return;
                  onCloseEditModal();
                }}
                onSubmittingChange={onEditSubmittingChange}
                onSubmit={onSubmitUpdateTransaction}
              />
            ) : null}
          </Modal>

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

          <ConfirmDeleteModal
            onRefreshConstraints={onRefreshConstraints}
            opened={!!deletingTransaction}
            onClose={onCloseDeleteModal}
            title={t("deleteTransaction")}
            name={
              deletingTransaction?.description || t("transactions:untitled")
            }
            onConfirm={onConfirmDeleteTransaction}
          />
        </>
      )}
    </PageShell>
  );
}
