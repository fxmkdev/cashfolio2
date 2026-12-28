import {
  getStatementImportExistingBookings,
  type StatementImportExistingBooking,
} from "@/server/statement-import";
import { useState } from "react";
import {
  useImportSubmission,
  type SubmitImport,
} from "./use-import-submission";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import type { AccountOption } from "@/shared/accounts/account-options";
import type { TransactionMutationValues } from "@/shared/transactions/transaction-input";
import type { LedgerAccount } from "../-ledger/page-types";
import {
  updateStatementImportDraftTransaction,
  type StatementImportCsvFormat,
  type StatementImportDraft,
} from "./index";
import { getStatementImportDisabledReason } from "./draft/account-options";
import { getStatementImportTransactionsToSubmit } from "./page-controller";
import { useStatementImportReviewState } from "./page-review-state";
import { useStatementImportUploadState } from "./page-upload-state";
import { getStatementImportReviewSnapshot } from "./draft/dirty-state";
import { refreshStatementImportMatches } from "./draft/matching";

export function useStatementImportPageState(args: {
  accountBookId: string;
  account: LedgerAccount;
  statementImportCsvFormat: StatementImportCsvFormat;
  accountBookStartDate: Date;
  accountOptions: AccountOption[];
  isSubmitting: boolean;
  onSubmittingChange: (isSubmitting: boolean) => void;
  onSubmit: SubmitImport;
  onRefreshConstraints?: () => Promise<void>;
}) {
  const {
    account,
    accountBookStartDate,
    accountOptions,
    isSubmitting,
    onSubmittingChange,
    onSubmit,
  } = args;
  const [drafts, setDrafts] = useState<StatementImportDraft[]>([]);
  const [existingBookings, setExistingBookings] = useState<
    StatementImportExistingBooking[]
  >([]);
  async function refreshConstraints() {
    const [bookings] = await Promise.all([
      getStatementImportExistingBookings({
        data: {
          accountBookId: args.accountBookId,
          accountId: account.id,
        },
      }),
      args.onRefreshConstraints?.(),
    ]);
    setExistingBookings(bookings);
    setDrafts((current) => refreshStatementImportMatches(current, bookings));
  }
  const { submitState, confirmed, uncertain, submit, refresh } =
    useImportSubmission({
      onSubmit,
      onSubmittingChange,
      refreshChoices: refreshConstraints,
    });
  const [editingDraftId, setEditingDraftId] = useState<string | undefined>();
  const [isEditSubmitting, setIsEditSubmitting] = useState(false);
  const [isEditorDirty, setIsEditorDirty] = useState(false);
  const [isReviewCellDirty, setIsReviewCellDirty] = useState(false);
  const [reviewBaseline, setReviewBaseline] = useState(() =>
    getStatementImportReviewSnapshot([]),
  );
  const guard = useUnsavedChangesGuard(
    !confirmed &&
      (getStatementImportReviewSnapshot(drafts) !== reviewBaseline ||
        isEditorDirty ||
        isReviewCellDirty),
  );

  const editingDraft = drafts.find((draft) => draft.id === editingDraftId);
  const reviewState = useStatementImportReviewState({
    account,
    accountBookStartDate,
    accountOptions,
    drafts,
    existingBookings,
    setDrafts,
    isSubmitting: isSubmitting || uncertain || confirmed,
    isEditSubmitting,
    onEditDraft: setEditingDraftId,
  });
  const uploadState = useStatementImportUploadState({
    accountBookId: args.accountBookId,
    account,
    statementImportCsvFormat: args.statementImportCsvFormat,
    draftsLength: drafts.length,
    isSubmitting: isSubmitting || uncertain || confirmed,
    isEditSubmitting,
    setDrafts: (nextDrafts) => {
      reviewState.resetInclusionAnchor();
      setReviewBaseline(getStatementImportReviewSnapshot(nextDrafts));
      setDrafts(nextDrafts);
    },
    setExistingBookings,
    clearEditingDraft: () => {
      setEditingDraftId(undefined);
      setIsEditorDirty(false);
      setIsReviewCellDirty(false);
    },
    requestConfirmation: guard.requestConfirmation,
  });

  async function handleImport() {
    if (
      confirmed ||
      uncertain ||
      reviewState.importDisabled ||
      getStatementImportDisabledReason(account)
    )
      return;
    await submit(getStatementImportTransactionsToSubmit(drafts));
  }

  function handleSaveDraft(values: TransactionMutationValues) {
    if (!editingDraft) return Promise.resolve();
    setDrafts((current) =>
      current.map((draft) =>
        draft.id === editingDraft.id
          ? updateStatementImportDraftTransaction({
              draft,
              transaction: values,
            })
          : draft,
      ),
    );
    setEditingDraftId(undefined);
    setIsEditorDirty(false);
    return Promise.resolve();
  }

  function closeEditDraft() {
    if (isEditSubmitting) return;
    setEditingDraftId(undefined);
    setIsEditorDirty(false);
  }

  return {
    submitState,
    refreshConstraints: refresh,
    confirmed,
    uncertain,
    activeStep: uploadState.activeStep,
    canReviewStatementImport: uploadState.canReviewStatementImport,
    ...reviewState,
    discardModalOpened: guard.isConfirmationOpen,
    discardAction: guard.isNavigationBlocked
      ? ("leave" as const)
      : ("upload" as const),
    confirmDiscard: guard.confirm,
    closeDiscardModal: guard.cancel,
    setIsEditorDirty,
    setIsReviewCellDirty,
    drafts,
    editingDraft,
    file: uploadState.file,
    handleFileChange: uploadState.handleFileChange,
    handleImport,
    handleSaveDraft,
    handleStepClick: uploadState.handleStepClick,
    importDisabled:
      confirmed ||
      uncertain ||
      submitState.isRefreshing ||
      reviewState.importDisabled,
    isEditSubmitting,
    parseErrors: uploadState.parseErrors,
    isCheckingExistingBookings: uploadState.isCheckingExistingBookings,
    setIsEditSubmitting,
    closeEditDraft,
  };
}
