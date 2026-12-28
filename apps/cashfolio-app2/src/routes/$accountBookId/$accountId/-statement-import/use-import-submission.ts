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
  async function submit(transactions: TransactionMutationValues[]) {
    if (!transactions.length || refreshLedger.current || responseLost.current)
      return;
    await submitState.runSubmit(async () => {
      // Keep the confirmed result even if the first refresh and later retries fail.
      try {
        refreshLedger.current = await onSubmit(transactions);
      } catch (error) {
        responseLost.current = getMutationError(error).isUncertainOutcome;
        throw error;
      }
      setConfirmed(true);
      await submitState.refreshConstraints("afterCommit");
    });
  }
  return { confirmed, uncertain, submitState, submit, refresh };
}
