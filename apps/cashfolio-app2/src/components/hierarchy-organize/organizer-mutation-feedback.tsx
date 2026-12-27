import { useTranslation } from "react-i18next";
import { MutationSubmitFeedback } from "@/components/dialogs/mutation-submit-feedback";
import type { Organizer } from "./use-organizer";

export function OrganizerMutationFeedback({
  organizer,
}: {
  organizer: Organizer;
}) {
  const { t } = useTranslation("organize");
  return (
    <MutationSubmitFeedback
      state={{ ...organizer.submitState, isWaiting: false }}
      refreshErrorMessage={
        organizer.submitState.submissionError
          ? undefined
          : t("refreshAfterSave")
      }
      onRefreshConstraints={organizer.refresh}
      onRetry={organizer.retry}
      retryDisabled={organizer.retryDisabled}
    />
  );
}
