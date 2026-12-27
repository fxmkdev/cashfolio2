import {
  Alert,
  Button,
  Container,
  Divider,
  Group,
  List,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { IconAlertTriangle, IconCheck, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  sharedBookImpact,
  type UserDeletionPreview,
} from "@/shared/users/user-deletion";

import wrappingButton from "../-wrapping-button.module.css";

export type UserDeletePageViewProps = {
  deleted: boolean;
  preview: UserDeletionPreview | null;
};

export function UserDeletePageView({
  deleted,
  preview,
}: UserDeletePageViewProps) {
  const { t } = useTranslation("userDeletion");
  if (deleted) {
    return <UserDeletedPage />;
  }

  if (!preview) {
    return null;
  }

  return (
    <Container size="sm" py="xl">
      <Stack gap="lg">
        <Title order={1}>{t("heading")}</Title>
        <Text c="dimmed">
          {preview.displayName
            ? t("namedWarning", { name: preview.displayName })
            : t("warning")}
        </Text>

        <Alert
          color="red"
          icon={<IconAlertTriangle size={18} />}
          title={t("irreversible")}
          variant="light"
        >
          {t("impact")}
          {preview.accountBooksToDelete.some((book) => book.viewerCount) && (
            <Text fw={700}>{t("sharedImpact")}</Text>
          )}
        </Alert>

        <Stack gap="xs">
          <Title order={2} size="h3">
            {t("owned")}
          </Title>
          <AccountBookList
            accountBooks={preview.accountBooksToDelete}
            emptyText={t("noOwned")}
          />
        </Stack>

        <Stack gap="xs">
          <Title order={2} size="h3">
            {t("viewed")}
          </Title>
          <AccountBookList
            accountBooks={preview.accountBooksToUnlink}
            emptyText={t("noViewed")}
          />
        </Stack>

        <Divider />

        <DeletionForm preview={preview} />
      </Stack>
    </Container>
  );
}

function DeletionForm({ preview }: { preview: UserDeletionPreview }) {
  const { t } = useTranslation("userDeletion");
  return (
    <form action="/user/delete" method="post">
      <input
        type="hidden"
        name="sharedBookImpact"
        value={sharedBookImpact(preview.accountBooksToDelete)}
      />
      <Group justify="end">
        <Button
          classNames={wrappingButton}
          color="red"
          leftSection={<IconTrash size={16} />}
          type="submit"
        >
          {t("confirm")}
        </Button>
      </Group>
    </form>
  );
}

function AccountBookList({
  accountBooks,
  emptyText,
}: {
  accountBooks: { id: string; name: string; viewerCount?: number }[];
  emptyText: string;
}) {
  const { t } = useTranslation("userDeletion");
  if (accountBooks.length === 0) {
    return (
      <Text c="dimmed" size="sm">
        {emptyText}
      </Text>
    );
  }

  return (
    <List spacing="xs">
      {accountBooks.map((accountBook) => (
        <List.Item key={accountBook.id}>
          {accountBook.name}
          {!!accountBook.viewerCount && (
            <Text span c="red">
              {" "}
              · {t("viewers", { count: accountBook.viewerCount })}
            </Text>
          )}
        </List.Item>
      ))}
    </List>
  );
}

function UserDeletedPage() {
  const { t } = useTranslation("userDeletion");
  return (
    <Container size="sm" py="xl">
      <Stack gap="lg">
        <Group gap="sm">
          <IconCheck size={28} />
          <Title order={1}>{t("deleted")}</Title>
        </Group>
        <Text c="dimmed">{t("deletedMessage")}</Text>
      </Stack>
    </Container>
  );
}
