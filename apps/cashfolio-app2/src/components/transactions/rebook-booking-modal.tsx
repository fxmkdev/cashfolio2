import type { RebookTarget } from "@/shared/transactions/transaction-input";
import { useTranslation } from "react-i18next";
import { MutationSubmitFeedback } from "../dialogs/mutation-submit-feedback";
import { Button, Group, Stack, Text } from "@mantine/core";
import { type FormEvent, useRef, useState } from "react";
import { useDialogSubmitState } from "../../hooks/use-dialog-submit-state";
import {
  AccountTreeSelect,
  type AccountTreeOption,
} from "../account-tree/account-tree-select";

export type RebookTargetOption = AccountTreeOption;

export function RebookBookingModal({
  targetAccounts,
  disabledReason,
  description,
  onClose,
  onSubmittingChange,
  onSubmit,
  onRefreshConstraints,
}: {
  targetAccounts: RebookTargetOption[];
  disabledReason?: string | null;
  description?: string;
  onClose: () => void;
  onRefreshConstraints?: () => Promise<void>;
  onSubmittingChange?: (isSubmitting: boolean) => void;
  onSubmit: (values: RebookTarget) => Promise<void>;
}) {
  const { t } = useTranslation("rebook");
  const submitState = useDialogSubmitState({
    onSubmittingChange,
    captureErrors: true,
    onRefreshConstraints,
  });
  const { isSubmitting, runSubmit } = submitState;
  const formRef = useRef<HTMLFormElement>(null);
  const selectionRef = useRef<RebookTargetOption | undefined>(undefined);
  const [selection, setSelection] = useState<RebookTargetOption>();
  const target = targetAccounts.find(
    (account) => account.value === selection?.value,
  );
  const newlyArchived = target?.archived && !selection?.archived;
  const [validationError, setValidationError] = useState<string | null>(null);

  const noEligibleAccountReason =
    disabledReason ?? (targetAccounts.length === 0 ? t("noTarget") : null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (noEligibleAccountReason) return;

    const selected = selectionRef.current;
    const selectedTargetAccountId = selected?.value;
    if (
      !selectedTargetAccountId ||
      !targetAccounts.some(
        (account) => account.value === selectedTargetAccountId,
      )
    ) {
      setValidationError(
        selectedTargetAccountId ? t("common:missingAccount") : t("required"),
      );
      return;
    }

    if (newlyArchived) {
      setValidationError(t("mutation:activeTarget"));
      return;
    }
    setValidationError(null);
    submitState.clearSubmissionError();

    await runSubmit(async () => {
      await onSubmit({
        targetAccountId: selectedTargetAccountId,
        ...(selected?.archived && { allowArchivedTarget: true }),
      });
    });
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit}>
      <Stack gap="md">
        {description && <Text size="sm">{description}</Text>}
        <AccountTreeSelect
          label={t("account")}
          placeholder={t("select")}
          accounts={targetAccounts}
          data-autofocus
          value={newlyArchived ? null : (selection?.value ?? null)}
          onChange={(value) => {
            selectionRef.current = targetAccounts.find(
              (account) => account.value === value,
            );
            setSelection(selectionRef.current);
            setValidationError(null);
            submitState.clearSubmissionError();
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;

            // Mantine handles the highlighted option after this handler.
            event.preventDefault();
            if (
              event.currentTarget.hasAttribute("aria-controls") &&
              (event.currentTarget.hasAttribute("aria-activedescendant") ||
                event.currentTarget.value !== target?.label)
            )
              return;
            formRef.current?.requestSubmit();
          }}
          disabled={isSubmitting || !!noEligibleAccountReason}
        />

        {!newlyArchived && target?.archived && (
          <Text size="sm" role="status">
            {target.archived === "account"
              ? t("archivedAccount")
              : t("archivedCategory")}
          </Text>
        )}

        {validationError && (
          <Text size="sm" c="red">
            {validationError}
          </Text>
        )}

        {noEligibleAccountReason && (
          <Text size="sm" c="dimmed">
            {noEligibleAccountReason}
          </Text>
        )}

        <MutationSubmitFeedback
          state={submitState}
          onRefreshConstraints={onRefreshConstraints}
        />

        <Group justify="end">
          <Button variant="subtle" onClick={onClose} disabled={isSubmitting}>
            {t("common:cancel")}
          </Button>
          <Button
            type="submit"
            loading={isSubmitting}
            disabled={isSubmitting || !!noEligibleAccountReason}
          >
            {t("submit")}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
