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
import type { UserDeletionPreview } from "@/shared/users/user-deletion";

export type UserDeletePageViewProps = {
  deleted: boolean;
  preview: UserDeletionPreview | null;
};

export function UserDeletePageView({
  deleted,
  preview,
}: UserDeletePageViewProps) {
  if (deleted) {
    return <UserDeletedPage />;
  }

  if (!preview) {
    return null;
  }

  return (
    <Container size="sm" py="xl">
      <Stack gap="lg">
        <Title order={1}>Delete Your Cashfolio Account</Title>
        <Text c="dimmed">
          This permanently deletes your Cashfolio account ({preview.displayName}
          ) and sign-in access.
        </Text>

        <Alert
          color="red"
          icon={<IconAlertTriangle size={18} />}
          title="This cannot be undone"
          variant="light"
        >
          All account books you own will be permanently deleted. Books you only
          view will remain available to other users.
          {preview.accountBooksToDelete.some((book) => book.viewerCount) && (
            <Text fw={700}>
              Your shared books will be deleted for everyone. All Viewers will
              lose access.
            </Text>
          )}
        </Alert>

        <Stack gap="xs">
          <Title order={2} size="h3">
            Account Books to Delete
          </Title>
          <AccountBookList
            accountBooks={preview.accountBooksToDelete}
            emptyText="No account books will be deleted."
          />
        </Stack>

        <Stack gap="xs">
          <Title order={2} size="h3">
            Account Books You’ll Leave
          </Title>
          <AccountBookList
            accountBooks={preview.accountBooksToUnlink}
            emptyText="You have no books to leave."
          />
        </Stack>

        <Divider />

        <form action="/user/delete" method="post">
          <input
            type="hidden"
            name="sharedBookCount"
            value={
              preview.accountBooksToDelete.filter((book) => book.viewerCount)
                .length
            }
          />
          <Group justify="end">
            <Button
              color="red"
              leftSection={<IconTrash size={16} />}
              type="submit"
            >
              Delete My Cashfolio Account
            </Button>
          </Group>
        </form>
      </Stack>
    </Container>
  );
}

function AccountBookList({
  accountBooks,
  emptyText,
}: {
  accountBooks: { id: string; name: string; viewerCount?: number }[];
  emptyText: string;
}) {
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
              · {accountBook.viewerCount}{" "}
              {accountBook.viewerCount === 1 ? "Viewer" : "Viewers"} will lose
              access
            </Text>
          )}
        </List.Item>
      ))}
    </List>
  );
}

function UserDeletedPage() {
  return (
    <Container size="sm" py="xl">
      <Stack gap="lg">
        <Group gap="sm">
          <IconCheck size={28} />
          <Title order={1}>Cashfolio account deleted</Title>
        </Group>
        <Text c="dimmed">
          Your Cashfolio account and sign-in access have been deleted.
        </Text>
      </Stack>
    </Container>
  );
}
