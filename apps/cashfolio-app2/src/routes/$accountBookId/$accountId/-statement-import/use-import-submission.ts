import { useRef, useState } from "react";
import { getMutationError } from "@/shared/resources/mutation-errors";
import { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import type { TransactionMutationValues } from "@/shared/transactions/transaction-input";

type RefreshLedger = () => Promise<void>;
export type SubmitImport = (
  transactions: TransactionMutationValues[],
) => Promise<RefreshLedger>;

export function useImportSubmission({
  onSubmit,
  onSubmittingChange,
  refreshChoices,
}: {
  onSubmit: SubmitImport;
  onSubmittingChange: (value: boolean) => void;
  refreshChoices: () => Promise<void>;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const responseLost = useRef(false);
  const refreshLedger = useRef<RefreshLedger | null>(null);
  const refresh = () => (refreshLedger.current ?? refreshChoices)();
  const submitState = useDialogSubmitState({
    captureErrors: true,
    onSubmittingChange,
    onRefreshConstraints: refresh,
  });
  const uncertain = !!submitState.submissionError?.isUncertainOutcome;
  function readImportError(error: unknown) {
    const failure = getMutationError(error);
    if (failure.isBusy || failure.importLimit || failure.statementRejection)
      return failure;
    // A gateway can replace a committed response with an ordinary Error.
    // Only an explicit server rejection makes this batch safe to submit again.
    responseLost.current = true;
    return { isBusy: false, isUncertainOutcome: true };
  }
  async function submit(transactions: TransactionMutationValues[]) {
    if (!transactions.length || refreshLedger.current || responseLost.current)
      return;
    await submitState.runSubmit(async () => {
      // Keep the confirmed result even if the first refresh and later retries fail.
      refreshLedger.current = await onSubmit(transactions);
      setConfirmed(true);
      await submitState.refreshConstraints("afterCommit");
    }, readImportError);
  }
  return { confirmed, uncertain, submitState, submit, refresh };
}
