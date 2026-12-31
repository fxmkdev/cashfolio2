import {
  Alert,
  Badge,
  Button,
  CopyButton,
  Divider,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import {
  IconCopy,
  IconCheck,
  IconLink,
  IconUserPlus,
} from "@tabler/icons-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  membershipMessage,
  runMembershipChange,
  type MembershipFailure,
} from "./-membership-change";
import type { getMembers } from "@/server/book-sharing";
import { useUserLocale } from "@/user-locale-context";

export type MemberData = Awaited<ReturnType<typeof getMembers>>;

type OwnerMembers = Extract<MemberData, { role: "OWNER" }>;
type Removal = { id: string; name: string } | "self";
type InvitationLink = { url: string; email: string };

type MembershipActions = {
  onInvite: (email: string) => Promise<string>;
  onRevoke: (id: string) => Promise<void>;
  onCancel: (id: string) => Promise<void>;
  onLeave: () => Promise<void>;
  onRefresh: (removed: boolean) => Promise<void>;
};
function useMembershipActions({
  onInvite,
  onRevoke,
  onCancel,
  onLeave,
  onRefresh,
}: MembershipActions) {
  const [inviting, setInviting] = useState(false);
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
          remove === "self" ? undefined : () => onRefresh(!!remove),
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  function confirmRemoval() {
    if (!remove) return;
    if (remove === "self") {
      void run(onLeave);
    } else {
      void run(() => onRevoke(remove.id));
    }
    setRemove(undefined);
  }
  function create(email: string) {
    setInviting(true);
    setEmail(email);
    void run(async () => {
      const token = await onInvite(email);
      setLink({
        url: new URL("/invitation#" + token, window.location.origin).href,
        email,
      });
      setEmail("");
    });
  }
  function cancel(id: string) {
    void run(() => onCancel(id));
  }
  return {
    inviting,
    openInvite: () => {
      setError(undefined);
      setInviting(true);
    },
    closeInvite: () => {
      setInviting(false);
      setEmail("");
      setLink(undefined);
      if (error !== "refresh_failed") setError(undefined);
    },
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

export function Members({
  members,
  ...callbacks
}: { members: MemberData } & MembershipActions) {
  const { t } = useTranslation("mutation");
  const actions = useMembershipActions(callbacks);
  const { busy, error, setRemove, inviting, link } = actions;
  const failure = error && (
    <Alert color="red" role="alert">
      {membershipMessage(error, t)}
    </Alert>
  );
  return (
    <Stack gap="sm">
      <RemovalDialog {...actions} />
      <Group justify="space-between">
        <Title order={3} size="h4">
          {t("bookSettings:members")}
        </Title>
        {members.role === "OWNER" && members.enabled && (
          <Button
            variant="default"
            leftSection={<IconUserPlus size={16} />}
            disabled={busy}
            onClick={actions.openInvite}
          >
            {t("bookSettings:invite")}
          </Button>
        )}
      </Group>
      <Divider />
      {!inviting && failure}
      <Modal
        opened={inviting}
        onClose={actions.closeInvite}
        title={t("bookSettings:invite")}
        closeButtonProps={{ "aria-label": t("common:close") }}
        closeOnEscape={!busy || !!link}
        closeOnClickOutside={!busy && !link}
        withCloseButton={!busy || !!link}
      >
        <Stack>
          {failure}
          {link ? (
            <CopyInvitation link={link} />
          ) : (
            <InvitationForm {...actions} />
          )}
        </Stack>
      </Modal>
      <Group gap="xs">
        <Text fw={500}>
          {members.role === "OWNER"
            ? t("bookSettings:you")
            : (members.ownerName ?? t("bookSettings:owner"))}
        </Text>
        <Badge>{t("bookSettings:owner")}</Badge>
      </Group>
      {members.role === "VIEWER" ? (
        <>
          <Group gap="xs">
            <Text fw={500}>{t("bookSettings:you")}</Text>
            <Badge color="gray">{t("bookSettings:viewer")}</Badge>
          </Group>
          <Text size="sm">{t("bookSettings:viewerHint")}</Text>
          <Button
            color="red"
            variant="outline"
            style={{ alignSelf: "flex-start" }}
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
  const { busy, setRemove } = actions;
  return (
    <>
      {members.viewers.map((viewer) => (
        <Group
          key={viewer.id}
          justify="space-between"
          pt="sm"
          style={{ borderTop: "1px solid var(--mantine-color-default-border)" }}
        >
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
      {!members.enabled && (
        <Text c="dimmed">{t("mutation:invitationsUnavailable")}</Text>
      )}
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
        <Text size="sm" c="dimmed">
          {t("bookSettings:instructions")}
        </Text>
        <TextInput
          required
          type="email"
          data-autofocus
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
    <Stack gap="xs">
      <TextInput
        label={t("invitation", { email: link.email })}
        value={link.url}
        readOnly
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
      />
      <CopyButton value={link.url}>
        {({ copied, copy }) => (
          <Button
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
      <Title order={4}>{t("bookSettings:pending")}</Title>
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
