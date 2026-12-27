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
        organizer.submitState.refreshError === "afterCommit"
          ? t("refreshAfterSave")
          : t("refreshHierarchy")
      }
      onRefreshConstraints={organizer.refresh}
      onRetry={organizer.retry}
      retryDisabled={organizer.retryDisabled}
    />
  );
}
