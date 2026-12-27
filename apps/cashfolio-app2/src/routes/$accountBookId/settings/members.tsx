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
import { useTranslation } from "react-i18next";
import {
  membershipMessage,
  runMembershipChange,
  type MembershipFailure,
} from "./-membership-change";
import {
  getMembers,
  inviteViewer,
  cancelInvitation,
  revokeViewer,
  leaveBook,
} from "@/server/book-sharing";
import { invalidateCachedUserAccountBooks } from "@/components/account-book-navigation/options";
import { useUserLocale } from "@/user-locale-context";
import { createDocumentTitleHead } from "@/shared/navigation/document-title";
import { NarrowPageShell } from "@/components/layout/narrow-page-shell";

export const Route = createFileRoute("/$accountBookId/settings/members")({
  loader: ({ params: { accountBookId } }) =>
    getMembers({ data: { accountBookId } }),
  head: ({ match }) =>
    createDocumentTitleHead(match.context.i18n.t("bookSettings:members")),
  component: Members,
});

type OwnerMembers = Extract<
  Awaited<ReturnType<typeof getMembers>>,
  { role: "OWNER" }
>;
type Removal = { id: string; name: string } | "self";
type InvitationLink = { url: string; email: string };

function useMembershipActions(accountBookId: string) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [link, setLink] = useState<InvitationLink>();
  const [remove, setRemove] = useState<Removal>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MembershipFailure>();
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    setLink(undefined);
    try {
      setError(
        await runMembershipChange(
          action,
          remove === "self" ? undefined : () => router.invalidate(),
        ),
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
  function cancel(id: string) {
    void run(() => cancelInvitation({ data: { accountBookId, id } }));
  }
  return {
    email,
    setEmail,
    link,
    remove,
    setRemove,
    busy,
    error,
    create,
    cancel,
    confirmRemoval,
  };
}

type Actions = ReturnType<typeof useMembershipActions>;

function Members() {
  const { t } = useTranslation("mutation");
  const { accountBookId } = Route.useParams();
  const members = Route.useLoaderData();
  const actions = useMembershipActions(accountBookId);
  const { busy, error, setRemove } = actions;
  return (
    <NarrowPageShell size="sm" style={{ overflowY: "auto" }}>
      <RemovalDialog {...actions} />
      <Stack gap="lg">
        <Title order={2}>{t("bookSettings:members")}</Title>
        {error && (
          <Alert color="red" role="alert">
            {membershipMessage(error, t)}
          </Alert>
        )}
        <Group justify="space-between">
          <Text fw={500}>
            {members.role === "OWNER"
              ? t("bookSettings:you")
              : (members.ownerName ?? t("bookSettings:owner"))}
          </Text>
          <Badge>{t("bookSettings:owner")}</Badge>
        </Group>
        {members.role === "VIEWER" ? (
          <>
            <Group justify="space-between">
              <Text fw={500}>{t("bookSettings:you")}</Text>
              <Badge color="gray">{t("bookSettings:viewer")}</Badge>
            </Group>
            <Text size="sm">{t("bookSettings:viewerHint")}</Text>
            <Button
              color="red"
              variant="outline"
              loading={busy}
              onClick={() => setRemove("self")}
            >
              {t("bookSettings:leave")}
            </Button>
          </>
        ) : (
          <OwnerControls members={members} actions={actions} />
        )}
      </Stack>
    </NarrowPageShell>
  );
}

function RemovalDialog({
  remove,
  setRemove,
  confirmRemoval,
}: Pick<Actions, "remove" | "setRemove" | "confirmRemoval">) {
  const { t } = useTranslation("bookSettings");
  return (
    <Modal
      closeButtonProps={{ "aria-label": t("common:close") }}
      opened={!!remove}
      onClose={() => setRemove(undefined)}
      title={
        remove === "self" ? t("bookSettings:leave") : t("bookSettings:revoke")
      }
    >
      <Stack>
        <Text>
          {remove === "self"
            ? t("bookSettings:leaveWarning")
            : t("revokeWarning", { name: remove?.name })}
        </Text>
        <Group justify="end">
          <Button variant="default" onClick={() => setRemove(undefined)}>
            {t("common:cancel")}
          </Button>
          <Button color="red" onClick={confirmRemoval}>
            {remove === "self"
              ? t("bookSettings:leave")
              : t("bookSettings:revoke")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function OwnerControls({
  members,
  actions,
}: {
  members: OwnerMembers;
  actions: Actions;
}) {
  const { t } = useTranslation("bookSettings");
  const { busy, setRemove, link } = actions;
  return (
    <>
      {members.viewers.map((viewer) => (
        <Group key={viewer.id} justify="space-between">
          <Stack gap={0}>
            <Group gap="xs">
              <Text fw={500}>{viewer.name ?? t("unnamed")}</Text>
              <Badge color="gray">{t("bookSettings:viewer")}</Badge>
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
                name: viewer.email ?? viewer.name ?? t("unnamed"),
              })
            }
          >
            {t("bookSettings:revoke")}
          </Button>
        </Group>
      ))}
      <Divider />
      {members.enabled ? (
        <InvitationForm {...actions} />
      ) : (
        <Text c="dimmed">{t("mutation:invitationsUnavailable")}</Text>
      )}
      {link && <CopyInvitation link={link} />}
      {members.invitations.length > 0 && (
        <PendingInvitations members={members} actions={actions} />
      )}
    </>
  );
}

function InvitationForm({
  email,
  setEmail,
  create,
  busy,
}: Pick<Actions, "email" | "setEmail" | "create" | "busy">) {
  const { t } = useTranslation("bookSettings");
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        create(email);
      }}
    >
      <Stack gap="sm">
        <Title order={3}>{t("bookSettings:invite")}</Title>
        <Text size="sm" c="dimmed">
          {t("bookSettings:instructions")}
        </Text>
        <TextInput
          required
          type="email"
          disabled={busy}
          maxLength={254}
          label={t("bookSettings:email")}
          value={email}
          onChange={(event) => setEmail(event.currentTarget.value)}
        />
        <Button
          type="submit"
          leftSection={<IconLink size={16} />}
          loading={busy}
        >
          {t("bookSettings:createLink")}
        </Button>
      </Stack>
    </form>
  );
}

function CopyInvitation({ link }: { link: InvitationLink }) {
  const { t } = useTranslation("bookSettings");
  return (
    <Paper withBorder p="md">
      <Stack gap="xs">
        <TextInput
          label={t("invitation", { email: link.email })}
          value={link.url}
          readOnly
          onFocus={(e) => e.currentTarget.select()}
        />
        <CopyButton value={link.url}>
          {({ copied, copy }) => (
            <Button
              variant="light"
              leftSection={
                copied ? <IconCheck size={16} /> : <IconCopy size={16} />
              }
              onClick={copy}
            >
              {copied ? t("accounts:copied") : t("bookSettings:copyLink")}
            </Button>
          )}
        </CopyButton>
        <Text size="xs" c="dimmed">
          {t("bookSettings:copyHint")}
        </Text>
      </Stack>
    </Paper>
  );
}

function PendingInvitations({
  members,
  actions,
}: {
  members: OwnerMembers;
  actions: Actions;
}) {
  const { t } = useTranslation("bookSettings");
  const locale = useUserLocale();
  const { busy, create, cancel } = actions;
  return (
    <>
      <Title order={3}>{t("bookSettings:pending")}</Title>
      {members.invitations.map((i) => (
        <Group key={i.id} justify="space-between">
          <Stack gap={0}>
            <Text>{i.email}</Text>
            <Text size="sm" c="dimmed">
              {t("expires", {
                date: new Date(i.expiresAt).toLocaleString(locale, {
                  timeZone: "UTC",
                  timeZoneName: "short",
                }),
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
                {t("bookSettings:replace")}
              </Button>
            )}
            <Button
              size="xs"
              variant="subtle"
              color="red"
              disabled={busy}
              onClick={() => cancel(i.id)}
            >
              {t("bookSettings:cancelInvite")}
            </Button>
          </Group>
        </Group>
      ))}
    </>
  );
}
