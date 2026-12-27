import {
  Alert,
  Badge,
  Button,
  CopyButton,
  Divider,
  Group,
  Paper,
  Modal,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { IconCopy, IconCheck, IconLink } from "@tabler/icons-react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import {
  getMembers,
  inviteViewer,
  cancelInvitation,
  revokeViewer,
  leaveBook,
} from "@/server/book-sharing";
import { invalidateCachedUserAccountBooks } from "@/components/account-book-navigation/options";
import { useUserLocale } from "@/user-locale-context";
import { NarrowPageShell } from "@/components/layout/narrow-page-shell";

export const Route = createFileRoute("/$accountBookId/settings/members")({
  loader: ({ params: { accountBookId } }) =>
    getMembers({ data: { accountBookId } }),
  component: Members,
});

function Members() {
  const { accountBookId } = Route.useParams();
  const members = Route.useLoaderData();
  const router = useRouter();
  const locale = useUserLocale();
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<{ url: string; email: string }>();
  const [remove, setRemove] = useState<{ id: string; name: string } | "self">();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setLink(undefined);
    try {
      await action();
      if (remove !== "self") await router.invalidate();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not update access. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  function confirmRemoval() {
    if (!remove) return;
    if (remove === "self") {
      void run(async () => {
        await leaveBook({ data: { accountBookId } });
        invalidateCachedUserAccountBooks();
        window.location.assign("/");
      });
    } else {
      void run(() => revokeViewer({ data: { accountBookId, id: remove.id } }));
    }
    setRemove(undefined);
  }
  function create(email: string) {
    void run(async () => {
      const token = await inviteViewer({ data: { accountBookId, email } });
      setLink({
        url: new URL("/invitation#" + token, window.location.origin).href,
        email,
      });
      setEmail("");
    });
  }
  return (
    <NarrowPageShell size="sm" style={{ overflowY: "auto" }}>
      <Modal
        opened={!!remove}
        onClose={() => setRemove(undefined)}
        title={remove === "self" ? "Leave Account Book" : "Revoke Access"}
      >
        <Stack>
          <Text>
            {remove === "self"
              ? "You’ll lose access to this book. You’ll need a new invitation to return."
              : `${remove?.name} will lose access to this account book and its reports.`}
          </Text>
          <Group justify="end">
            <Button variant="default" onClick={() => setRemove(undefined)}>
              Cancel
            </Button>
            <Button color="red" onClick={confirmRemoval}>
              {remove === "self" ? "Leave Account Book" : "Revoke Access"}
            </Button>
          </Group>
        </Stack>
      </Modal>
      <Stack gap="lg">
        <Title order={2}>Members</Title>
        {error && (
          <Alert color="red" role="alert">
            {error}
          </Alert>
        )}
        <Group justify="space-between">
          <Text fw={500}>
            {members.role === "OWNER" ? "You" : members.ownerName}
          </Text>
          <Badge>Owner</Badge>
        </Group>
        {members.role === "VIEWER" ? (
          <>
            <Group justify="space-between">
              <Text fw={500}>You</Text>
              <Badge color="gray">Viewer</Badge>
            </Group>
            <Text size="sm">
              You can view this book and its reports. If you leave, you’ll need
              a new invitation to return.
            </Text>
            <Button
              color="red"
              variant="outline"
              loading={busy}
              onClick={() => setRemove("self")}
            >
              Leave Account Book
            </Button>
          </>
        ) : (
          <>
            {members.viewers.map((viewer) => (
              <Group key={viewer.id} justify="space-between">
                <Stack gap={0}>
                  <Group gap="xs">
                    <Text fw={500}>{viewer.name}</Text>
                    <Badge color="gray">Viewer</Badge>
                  </Group>
                  <Text size="sm" c="dimmed">
                    {viewer.email}
                  </Text>
                </Stack>
                <Button
                  color="red"
                  variant="subtle"
                  disabled={busy}
                  onClick={() =>
                    setRemove({
                      id: viewer.id,
                      name: viewer.email ?? viewer.name,
                    })
                  }
                >
                  Revoke Access
                </Button>
              </Group>
            ))}
            <Divider />
            {members.enabled ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  create(email);
                }}
              >
                <Stack gap="sm">
                  <Title order={3}>Invite a Viewer</Title>
                  <Text size="sm" c="dimmed">
                    Share the link yourself. Only the verified address below can
                    accept it, once, within seven days. Creating another link
                    for the same address replaces the previous one.
                  </Text>
                  <TextInput
                    required
                    type="email"
                    maxLength={254}
                    label="Email Address"
                    value={email}
                    onChange={(event) => setEmail(event.currentTarget.value)}
                  />
                  <Button
                    type="submit"
                    leftSection={<IconLink size={16} />}
                    loading={busy}
                  >
                    Create Invitation Link
                  </Button>
                </Stack>
              </form>
            ) : (
              <Text c="dimmed">Invitations are currently unavailable.</Text>
            )}
            {link && (
              <Paper withBorder p="md">
                <Stack gap="xs">
                  <TextInput
                    label={"Invitation for " + link.email}
                    value={link.url}
                    readOnly
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <CopyButton value={link.url}>
                    {({ copied, copy }) => (
                      <Button
                        variant="light"
                        leftSection={
                          copied ? (
                            <IconCheck size={16} />
                          ) : (
                            <IconCopy size={16} />
                          )
                        }
                        onClick={copy}
                      >
                        {copied ? "Copied" : "Copy Invitation Link"}
                      </Button>
                    )}
                  </CopyButton>
                  <Text size="xs" c="dimmed">
                    Copy this link now. Once you leave, you’ll need to create a
                    replacement.
                  </Text>
                </Stack>
              </Paper>
            )}
            {members.invitations.length > 0 && (
              <>
                <Title order={3}>Pending Invitations</Title>
                {members.invitations.map((i) => (
                  <Group key={i.id} justify="space-between">
                    <Stack gap={0}>
                      <Text>{i.email}</Text>
                      <Text size="sm" c="dimmed">
                        Expires{" "}
                        {new Date(i.expiresAt).toLocaleString(locale, {
                          timeZone: "UTC",
                          timeZoneName: "short",
                        })}
                      </Text>
                    </Stack>
                    <Group gap="xs">
                      {members.enabled && (
                        <Button
                          size="xs"
                          variant="default"
                          disabled={busy}
                          onClick={() => create(i.email)}
                        >
                          Replace Link
                        </Button>
                      )}
                      <Button
                        size="xs"
                        variant="subtle"
                        color="red"
                        disabled={busy}
                        onClick={() =>
                          void run(() =>
                            cancelInvitation({
                              data: { accountBookId, id: i.id },
                            }),
                          )
                        }
                      >
                        Cancel Invitation
                      </Button>
                    </Group>
                  </Group>
                ))}
              </>
            )}
          </>
        )}
      </Stack>
    </NarrowPageShell>
  );
}
