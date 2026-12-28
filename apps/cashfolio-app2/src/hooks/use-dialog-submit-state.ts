import {
  type AccountManagementContext,
  contextualAccountIssue,
} from "@/shared/accounts/account-presentation";
import { useCallback, useEffect, useRef, useState } from "react";
import { getMutationError } from "../shared/resources/mutation-errors";

type RefreshFailure = "constraints" | "afterCommit";

export function useDialogSubmitState({
  onSubmittingChange,
  captureErrors = false,
  onRefreshConstraints,
  accountContext,
}: {
  onSubmittingChange?: (isSubmitting: boolean) => void;
  captureErrors?: boolean;
  onRefreshConstraints?: () => Promise<void>;
  accountContext?: AccountManagementContext;
} = {}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isWaiting, setIsWaiting] = useState(false);
  const [submissionError, setSubmissionError] = useState<ReturnType<
    typeof getMutationError
  > | null>(null);
  const [refreshError, setRefreshError] = useState<RefreshFailure | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const isRefreshingRef = useRef(false);
  const waitingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const refreshRef = useRef(onRefreshConstraints);
  refreshRef.current = onRefreshConstraints;
  const accountContextRef = useRef(accountContext);
  accountContextRef.current = accountContext;
  const isSubmittingRef = useRef(false);
  const onSubmittingChangeRef = useRef(onSubmittingChange);

  useEffect(() => {
    onSubmittingChangeRef.current = onSubmittingChange;
  }, [onSubmittingChange]);

  const setSubmitting = useCallback((next: boolean) => {
    clearTimeout(waitingTimer.current);
    setIsWaiting(false);
    if (next) {
      waitingTimer.current = setTimeout(() => setIsWaiting(true), 2_000);
    }
    isSubmittingRef.current = next;
    setIsSubmitting(next);
    onSubmittingChangeRef.current?.(next);
  }, []);

  const refreshConstraints = useCallback(
    async (reason: RefreshFailure = "constraints") => {
      if (!refreshRef.current || isRefreshingRef.current) return false;
      isRefreshingRef.current = true;
      setIsRefreshing(true);
      try {
        await refreshRef.current();
        setRefreshError(null);
        return true;
      } catch {
        // Retain the original save outcome through dismissal and repeated reads.
        setRefreshError((current) => current ?? reason);
        return false;
      } finally {
        isRefreshingRef.current = false;
        setIsRefreshing(false);
      }
    },
    [],
  );

  const runSubmit = useCallback(
    async (
      submit: () => void | Promise<void>,
      readError = getMutationError,
    ) => {
      if (isSubmittingRef.current || isRefreshingRef.current) return false;

      setSubmissionError(null);
      setRefreshError(null);
      setSubmitting(true);
      try {
        await submit();
        return true;
      } catch (error) {
        if (!captureErrors) throw error;
        const mutationError = readError(error);
        if (mutationError.accountIssue && accountContextRef.current) {
          mutationError.accountIssue = contextualAccountIssue(
            mutationError.accountIssue,
            accountContextRef.current,
          );
        }
        setSubmissionError(mutationError);
        clearTimeout(waitingTimer.current);
        setIsWaiting(false);
        await refreshConstraints();
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [captureErrors, refreshConstraints, setSubmitting],
  );

  useEffect(() => {
    return () => {
      clearTimeout(waitingTimer.current);
      if (isSubmittingRef.current) {
        onSubmittingChangeRef.current?.(false);
      }
    };
  }, []);

  const clearSubmissionError = useCallback(() => setSubmissionError(null), []);
  const clearRefreshError = useCallback(() => setRefreshError(null), []);
  return {
    isSubmitting,
    isWaiting,
    submissionError,
    refreshError,
    isRefreshing,
    refreshConstraints,
    clearSubmissionError,
    clearRefreshError,
    runSubmit,
  };
}
