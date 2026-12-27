import {
  RESOURCE_LIMITS,
  transactionLimit,
} from "@/shared/resources/resource-limits";
import type { StatementIssue } from "./types";
import { useRef, useState } from "react";
import {
  getStatementImportExistingBookings,
  type StatementImportExistingBooking,
} from "@/server/statement-import";
import { matchStatementImportDrafts } from "./draft/matching";
import type { LedgerAccount } from "../-ledger/page-types";
import {
  parseStatementImportCsv,
  type StatementImportCsvFormat,
  type StatementImportDraft,
} from "./index";

export type StatementImportPageStep = "upload" | "review";

export function useStatementImportUploadState(args: {
  accountBookId: string;
  account: LedgerAccount;
  statementImportCsvFormat: StatementImportCsvFormat;
  draftsLength: number;
  isSubmitting: boolean;
  isEditSubmitting: boolean;
  setDrafts: (drafts: StatementImportDraft[]) => void;
  setExistingBookings: (bookings: StatementImportExistingBooking[]) => void;
  clearEditingDraft: () => void;
  requestConfirmation: (action: () => void) => void;
}) {
  const {
    account,
    statementImportCsvFormat,
    draftsLength,
    isSubmitting,
    isEditSubmitting,
    setDrafts,
    setExistingBookings,
    clearEditingDraft,
    requestConfirmation,
  } = args;
  const [file, setFile] = useState<File | null>(null);
  const [parseErrors, setParseErrors] = useState<StatementIssue[]>([]);
  const [isCheckingExistingBookings, setIsCheckingExistingBookings] =
    useState(false);
  const [activeStep, setActiveStep] =
    useState<StatementImportPageStep>("upload");
  const fileReadRequestId = useRef(0);

  const canReviewStatementImport =
    !isCheckingExistingBookings && draftsLength > 0 && parseErrors.length === 0;
  const canNavigateStatementImportSteps = !isSubmitting && !isEditSubmitting;

  async function handleFileChange(nextFile: File | null) {
    const requestId = fileReadRequestId.current + 1;
    fileReadRequestId.current = requestId;
    setFile(nextFile);
    clearStatementImportReviewState();
    setIsCheckingExistingBookings(false);
    setActiveStep("upload");
    if (!nextFile) {
      return;
    }

    setIsCheckingExistingBookings(true);
    try {
      if (nextFile.size > RESOURCE_LIMITS.bodyBytes) {
        setParseErrors([{ code: "size" }]);
        return;
      }
      const text = await nextFile.text();
      if (requestId !== fileReadRequestId.current) return;

      const result = parseStatementImportCsv({
        text,
        currentAccount: account,
        format: statementImportCsvFormat,
      });
      setParseErrors(result.errors);
      if (result.errors.length > 0 || result.drafts.length === 0) return;

      const limit = transactionLimit(
        result.drafts.map((draft) => draft.transaction),
      );
      if (limit) {
        setParseErrors([{ code: "importLimit", limit }]);
        return;
      }
      const bookings = await getStatementImportExistingBookings({
        data: {
          accountBookId: args.accountBookId,
          accountId: account.id,
        },
      });
      if (requestId !== fileReadRequestId.current) return;

      setExistingBookings(bookings);
      setDrafts(matchStatementImportDrafts(result.drafts, bookings));
      setActiveStep("review");
    } catch {
      if (requestId !== fileReadRequestId.current) return;
      setParseErrors([{ code: "read" }]);
    } finally {
      if (requestId === fileReadRequestId.current) {
        setIsCheckingExistingBookings(false);
      }
    }
  }

  function resetStatementImportReview() {
    fileReadRequestId.current += 1;
    setIsCheckingExistingBookings(false);
    setFile(null);
    clearStatementImportReviewState();
    setActiveStep("upload");
  }

  function handleStepClick(nextStep: number) {
    if (nextStep === 0) {
      handleUploadStepClick();
      return;
    }

    handleReviewStepClick();
  }

  function handleUploadStepClick() {
    if (activeStep === "upload" || !canNavigateStatementImportSteps) {
      return;
    }

    requestConfirmation(resetStatementImportReview);
  }

  function handleReviewStepClick() {
    if (!canNavigateStatementImportSteps || !canReviewStatementImport) {
      return;
    }

    setActiveStep("review");
  }

  function clearStatementImportReviewState() {
    setParseErrors([]);
    setDrafts([]);
    setExistingBookings([]);
    clearEditingDraft();
  }

  return {
    activeStep,
    canReviewStatementImport,
    file,
    handleFileChange,
    handleStepClick,
    isCheckingExistingBookings,
    parseErrors,
    resetStatementImportReview,
  };
}
