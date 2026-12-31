import { useState } from "react";
import {
  runMembershipChange,
  type MembershipFailure,
} from "./-membership-change";

type Removal = { id: string; name: string } | "self";
export type InvitationLink = { url: string; email: string };

export type MembershipActions = {
  onInvite: (email: string) => Promise<string>;
  onRevoke: (id: string) => Promise<void>;
  onCancel: (id: string) => Promise<void>;
  onLeave: () => Promise<void>;
  onRefresh: (removed: boolean) => Promise<void>;
};

export function useMembershipActions({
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

export type Actions = ReturnType<typeof useMembershipActions>;
