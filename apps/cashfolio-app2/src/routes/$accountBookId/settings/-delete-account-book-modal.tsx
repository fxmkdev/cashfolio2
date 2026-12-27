import type { TFunction } from "i18next";
import { Trans, useTranslation } from "react-i18next";
import { Button, Group, Modal, Stack, Text, TextInput } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCheck, IconTrash } from "@tabler/icons-react";
import { type FormEvent, useEffect, useState } from "react";
import { MutationSubmitFeedback } from "@/components/dialogs/mutation-submit-feedback";
import { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";

function showAccountBookDeletedNotification(t: TFunction<"notifications">) {
  notifications.show({
    color: "green",
    icon: <IconCheck size={16} />,
    title: t("deleted"),
    message: t("bookDeleted"),
    withBorder: true,
  });
}

export function isDeleteAccountBookConfirmationMatch(args: {
  confirmationName: string;
  accountBookName: string;
}): boolean {
  return args.confirmationName.trim() === args.accountBookName;
}

export function DeleteAccountBookModal(args: {
  opened: boolean;
  viewerCount?: number;
  accountBookName: string;
  onClose: () => void;
  onConfirm: (values: { confirmationName: string }) => Promise<void>;
  onRefreshConstraints?: () => Promise<void>;
  onSubmittingChange?: (isSubmitting: boolean) => void;
}) {
  const { t } = useTranslation("notifications");
  const submitState = useDialogSubmitState({
    captureErrors: true,
    onRefreshConstraints: args.onRefreshConstraints,
    onSubmittingChange: args.onSubmittingChange,
  });
  const { isSubmitting, runSubmit, clearSubmissionError } = submitState;
  const [confirmationName, setConfirmationName] = useState("");
  const confirmationMatches = isDeleteAccountBookConfirmationMatch({
    confirmationName,
    accountBookName: args.accountBookName,
  });

  useEffect(() => {
    if (!args.opened) {
      setConfirmationName("");
      clearSubmissionError();
    }
  }, [args.opened, clearSubmissionError]);

  const handleClose = () => {
    if (isSubmitting) return;
    args.onClose();
  };

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!confirmationMatches) return;

    clearSubmissionError();
    await runSubmit(async () => {
      await args.onConfirm({ confirmationName });
      showAccountBookDeletedNotification(t);
    });
  }

  return (
    <Modal
      opened={args.opened}
      onClose={handleClose}
      title={t("bookSettings:deleteTitle")}
      closeButtonProps={{ "aria-label": t("common:close") }}
      closeOnEscape={!isSubmitting}
      closeOnClickOutside={!isSubmitting}
      withCloseButton={!isSubmitting}
    >
      <form onSubmit={handleSubmit}>
        <Stack gap="md">
          <Text>
            <Trans
              i18nKey="bookSettings:warning"
              components={{ bookName: <strong>{args.accountBookName}</strong> }}
            />
          </Text>
          {!!args.viewerCount && (
            <Text fw={600} c="red">
              {t("bookSettings:removeAccess", { count: args.viewerCount })}
            </Text>
          )}
          <Text size="sm" c="dimmed">
            {t("bookSettings:confirm")}
          </Text>
          <TextInput
            label={t("onboarding:name")}
            value={confirmationName}
            onChange={(event) => setConfirmationName(event.currentTarget.value)}
            disabled={isSubmitting}
            data-autofocus
          />

          <MutationSubmitFeedback
            state={submitState}
            onRefreshConstraints={args.onRefreshConstraints}
          />

          <Group justify="flex-end">
            <Button
              variant="subtle"
              onClick={handleClose}
              disabled={isSubmitting}
            >
              {t("common:cancel")}
            </Button>
            <Button
              color="red"
              type="submit"
              loading={isSubmitting}
              disabled={isSubmitting || !confirmationMatches}
              leftSection={<IconTrash size={16} />}
            >
              {t("bookSettings:deleteTitle")}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
