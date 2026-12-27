import { useTranslation } from "react-i18next";
import { useAssetClasses } from "@/classification-context";
import { Button, Group, Modal, Stack, Text } from "@mantine/core";
import { useState } from "react";

import { AssetClassTreeSelect } from "@/components/controls/asset-class-tree-select";
import { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import { MutationSubmitFeedback } from "@/components/dialogs/mutation-submit-feedback";
import type { AccountBulkActionTarget } from "./targets";

type AssignmentProps = {
  target: AccountBulkActionTarget;
  onClose: () => void;
  onSubmit: (assetClassId: string | null) => Promise<void>;
  onRefreshConstraints?: () => Promise<void>;
};
type SubmitState = ReturnType<typeof useDialogSubmitState>;
type FieldProps = {
  value: string | null;
  setValue: (value: string | null) => void;
  state: SubmitState;
  nodes: ReturnType<typeof useAssetClasses>;
};
function AssignmentDescription({ target }: Pick<AssignmentProps, "target">) {
  const { t } = useTranslation("accounts");
  const count = target.accountIds.length;
  return (
    <>
      <Text size="sm">
        {t("update", { count, archived: target.archivedCount })}
      </Text>
      <Text size="sm">{t("accounts:replaceClasses")}</Text>
    </>
  );
}
function AssignmentField({ value, setValue, state, nodes }: FieldProps) {
  const { t } = useTranslation("accounts");
  return (
    <AssetClassTreeSelect
      openOnFocus={false}
      searchable
      label={t("accounts:assetClass")}
      placeholder={t("accounts:selectClass")}
      nodes={nodes}
      unclassifiedValue="unclassified"
      value={value}
      onChange={(next) => {
        setValue(next);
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
export function AssetClassAssignmentDialog(props: AssignmentProps) {
  const { t } = useTranslation("accounts");
  const nodes = useAssetClasses();
  const [value, setValue] = useState<string | null>(null);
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
      title={t("bulkActions:setClass")}
      closeButtonProps={{ "aria-label": t("common:close") }}
      closeOnEscape={!state.isSubmitting}
      closeOnClickOutside={!state.isSubmitting}
      withCloseButton={!state.isSubmitting}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (value === null) return;
          void state.runSubmit(() =>
            props.onSubmit(value === "unclassified" ? null : (value as string)),
          );
        }}
      >
        <Stack>
          <AssignmentDescription target={props.target} />
          <AssignmentField
            value={value}
            setValue={setValue}
            state={state}
            nodes={nodes}
          />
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
