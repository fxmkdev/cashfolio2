import { useTranslation } from "react-i18next";
import { Button, Divider, Group, Stack, Text, Title } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import { DeleteAccountBookModal } from "./-delete-account-book-modal";

export function SettingsActions(args: {
  accountBookName: string;
  viewerCount?: number;
  onDelete: (values: { confirmationName: string }) => Promise<void>;
  onRefreshConstraints?: () => Promise<void>;
}) {
  const { t } = useTranslation("bookSettings");
  const isHydrated = useHydrated();
  const [deleteModalOpened, setDeleteModalOpened] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  return (
    <Stack>
      <Divider />
      <Group justify="space-between">
        <Stack gap={4} flex="1 1 240px">
          <Title order={3} size="h4">
            {t("deleteTitle")}
          </Title>
          <Text c="dimmed" size="sm">
            {t("deleteHint")}
          </Text>
        </Stack>
        <Button
          variant="outline"
          color="red"
          leftSection={<IconTrash size={16} />}
          disabled={!isHydrated || isSubmitting}
          onClick={() => setDeleteModalOpened(true)}
        >
          {t("deleteAction")}
        </Button>
      </Group>
      <DeleteAccountBookModal
        viewerCount={args.viewerCount}
        opened={deleteModalOpened}
        accountBookName={args.accountBookName}
        onClose={() => setDeleteModalOpened(false)}
        onConfirm={args.onDelete}
        onRefreshConstraints={args.onRefreshConstraints}
        onSubmittingChange={setIsSubmitting}
      />
    </Stack>
  );
}
