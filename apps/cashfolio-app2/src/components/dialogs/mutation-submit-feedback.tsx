import { useTranslation } from "react-i18next";
import { useUserLocale } from "@/user-locale-context";
import { mutationMessage } from "./mutation-message";
import { Alert, Button, Group, Text } from "@mantine/core";
import type { useDialogSubmitState } from "../../hooks/use-dialog-submit-state";

export function MutationSubmitFeedback({
  state,
  onRefreshConstraints,
  onRetry,
  retryDisabled = false,
  refreshErrorMessage,
}: {
  state: ReturnType<typeof useDialogSubmitState>;
  onRefreshConstraints?: () => Promise<void>;
  onRetry?: () => void;
  retryDisabled?: boolean;
  refreshErrorMessage?: string;
}) {
  const { t } = useTranslation("mutation");
  const locale = useUserLocale();
  return (
    <>
      {state.isWaiting && !state.submissionError && (
        <Text size="sm" c="dimmed" role="status">
          {t("waiting")}
        </Text>
      )}
      {state.submissionError && (
        <Alert color="red" role="alert">
          {mutationMessage(state.submissionError, t, locale)}
        </Alert>
      )}
      {state.refreshError && (
        <Alert color="yellow" role="alert">
          {refreshErrorMessage ?? t("refreshError")}
        </Alert>
      )}
      {(state.submissionError || state.refreshError) && (
        <Group>
          {onRefreshConstraints && (
            <Button
              variant="light"
              size="xs"
              loading={state.isRefreshing}
              disabled={state.isSubmitting}
              onClick={() => void state.refreshConstraints()}
            >
              {t("refresh")}
            </Button>
          )}
          {state.submissionError?.isBusy && (
            <Button
              size="xs"
              type={onRetry ? "button" : "submit"}
              disabled={
                retryDisabled || state.isSubmitting || state.isRefreshing
              }
              onClick={onRetry}
            >
              {t("retry")}
            </Button>
          )}
        </Group>
      )}
    </>
  );
}
