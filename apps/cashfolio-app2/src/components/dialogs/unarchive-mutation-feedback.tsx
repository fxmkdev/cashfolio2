import { useTranslation } from "react-i18next";
import { Stack, Text } from "@mantine/core";
import type { useUnarchiveMutation } from "../../hooks/use-unarchive-mutation";
import { MutationSubmitFeedback } from "./mutation-submit-feedback";

export function UnarchiveMutationFeedback({
  recovery,
  onRefreshConstraints,
  isCategory = false,
}: {
  isCategory?: boolean;
  recovery?: ReturnType<typeof useUnarchiveMutation>;
  onRefreshConstraints?: () => Promise<void>;
}) {
  const { t } = useTranslation("common");
  if (!recovery?.target) return null;
  return (
    <Stack gap="xs">
      <Text size="sm">
        {t("unarchiveName", { name: recovery.target.name })}
      </Text>
      <MutationSubmitFeedback
        state={recovery.submitState}
        onRefreshConstraints={onRefreshConstraints}
        onRetry={recovery.retry}
        retryDisabled={recovery.retryDisabled}
      />
      {recovery.submitState.submissionError && recovery.retryDisabled && (
        <Text size="sm">
          {isCategory
            ? t("unarchiveCategoryUnavailable")
            : t("unarchiveAccountUnavailable")}
        </Text>
      )}
    </Stack>
  );
}
