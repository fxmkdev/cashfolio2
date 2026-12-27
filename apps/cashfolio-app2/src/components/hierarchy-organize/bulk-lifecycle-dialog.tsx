import { useTranslation } from "react-i18next";
import { ConfirmArchiveModal } from "@/components/dialogs/confirm-archive-modal";
import { ConfirmDeleteModal } from "@/components/dialogs/confirm-delete-modal";
import type { OrganizeNodeRef } from "@/shared/hierarchy-organize/types";
import type { Organizer } from "./use-organizer";
import { bulkLifecycleAvailability } from "./lifecycle";

export type BulkLifecycleDialog = {
  action: "archive" | "delete";
  items: OrganizeNodeRef[];
};

export function OrganizerBulkLifecycleDialog({
  dialog,
  organizer,
  onClose,
}: {
  dialog?: BulkLifecycleDialog;
  organizer: Organizer;
  onClose: () => void;
}) {
  const { t } = useTranslation("organize");
  const items = dialog?.items ?? [];
  const groups = items.filter(
    (item) => item.nodeType === "accountGroup",
  ).length;
  const accounts = items.length - groups;
  const names = items.map(
    (item) =>
      organizer.snapshot?.nodes.find((node) => node.id === item.id)?.name ??
      t("unavailable"),
  );
  const available = bulkLifecycleAvailability(
    organizer.snapshot,
    items,
    dialog?.action ?? "archive",
  );
  const props = {
    onClose,
    name: t("targets", {
      groups: t("groups", { count: groups }),
      accounts: t("accounts", { count: accounts }),
      names: names.join(", "),
    }),
    confirmDisabled:
      !available.enabled ||
      organizer.blocked ||
      (!!organizer.submitState.submissionError?.isBusy &&
        organizer.retryDisabled),
    submitState: { ...organizer.submitState, isSubmitting: organizer.pending },
    onRefreshConstraints: organizer.refresh,
    onConfirm: async () => {
      if (dialog)
        await organizer.performBulkLifecycle(dialog.action, items, onClose);
    },
  };
  return (
    <>
      <ConfirmArchiveModal
        {...props}
        title={t("archive")}
        opened={dialog?.action === "archive"}
      />
      <ConfirmDeleteModal
        {...props}
        title={t("delete")}
        opened={dialog?.action === "delete"}
      />
    </>
  );
}
