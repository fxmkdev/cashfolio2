import { useTranslation } from "react-i18next";
import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { useState } from "react";
import type { AccountTrackingMethod } from "@/.prisma-client/enums";
import { TrackingMethodField } from "@/components/account-editor/tracking-method-field";
import { MutationSubmitFeedback } from "@/components/dialogs/mutation-submit-feedback";
import { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import type { TrackingMethodBulkActionTarget } from "./targets";

type AssignmentProps = {
  target: TrackingMethodBulkActionTarget;
  onClose: () => void;
  onSubmit: (trackingMethod: AccountTrackingMethod) => Promise<void>;
  onRefreshConstraints?: () => Promise<void>;
};
type SubmitState = ReturnType<typeof useDialogSubmitState>;
type FieldProps = {
  value: AccountTrackingMethod | null;
  setValue: (value: AccountTrackingMethod | null) => void;
  state: SubmitState;
};
function AssignmentDescription({ target }: Pick<AssignmentProps, "target">) {
  const { t } = useTranslation("accounts");
  const count = target.accountIds.length;
  return (
    <>
      <Text size="sm">
        {t("updateCurrency", { count, archived: target.archivedCount })}
      </Text>
      {target.skippedCount > 0 && (
        <Text size="sm">{t("skipped", { count: target.skippedCount })}</Text>
      )}
      <Text size="sm">{t("accounts:replaceTracking")}</Text>
    </>
  );
}
function AssignmentField({ value, setValue, state }: FieldProps) {
  const { t } = useTranslation("accounts");
  return (
    <TrackingMethodField
      openOnFocus={false}
      placeholder={t("accounts:selectTracking")}
      value={value}
      onChange={(next) => {
        setValue(next as AccountTrackingMethod | null);
        state.clearSubmissionError();
      }}
      disabled={state.isSubmitting}
      data-autofocus
    />
  );
}
function AssignmentButtons({
  value,
  state,
  onClose,
}: Pick<FieldProps, "value" | "state"> & Pick<AssignmentProps, "onClose">) {
  const { t } = useTranslation("accounts");
  return (
    <Group justify="end">
      <Button variant="subtle" onClick={onClose} disabled={state.isSubmitting}>
        {t("common:cancel")}
      </Button>
      <Button
        type="submit"
        loading={state.isSubmitting}
        disabled={value === null || state.isSubmitting || state.isRefreshing}
      >
        {t("accounts:apply")}
      </Button>
    </Group>
  );
}
export function TrackingMethodAssignmentDialog(props: AssignmentProps) {
  const { t } = useTranslation("accounts");
  const [value, setValue] = useState<AccountTrackingMethod | null>(null);
  const state = useDialogSubmitState({
    captureErrors: true,
    onRefreshConstraints: props.onRefreshConstraints,
  });

  return (
    <Modal
      opened
      onClose={() => {
        if (!state.isSubmitting) props.onClose();
      }}
      title={t("bulkActions:setTracking")}
      closeButtonProps={{ "aria-label": t("common:close") }}
      closeOnEscape={!state.isSubmitting}
      closeOnClickOutside={!state.isSubmitting}
      withCloseButton={!state.isSubmitting}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (value === null) return;
          void state.runSubmit(() => props.onSubmit(value));
        }}
      >
        <Stack>
          <AssignmentDescription target={props.target} />
          <AssignmentField value={value} setValue={setValue} state={state} />
          <MutationSubmitFeedback
            state={state}
            onRefreshConstraints={props.onRefreshConstraints}
            retryDisabled={value === null}
          />

          <AssignmentButtons
            value={value}
            state={state}
            onClose={props.onClose}
          />
        </Stack>
      </form>
    </Modal>
  );
}
