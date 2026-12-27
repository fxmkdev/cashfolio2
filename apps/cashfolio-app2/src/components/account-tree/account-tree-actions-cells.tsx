import { useAccountActionReason } from "./use-account-action-reason";
import { useTranslation } from "react-i18next";
import { RowActionsMenu } from "@/components/grid/row-actions-menu";
import {
  IconArchive,
  IconArrowsMove,
  IconArchiveOff,
  IconPencil,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";

export function ArchivedAccountTreeActionsCell({
  rowLabel,
  deleteLabel,
  deletable,
  unarchiveLabel,
  onMove,
  onEdit,
  onDelete,
  unarchivable,
  onUnarchive,
  unarchivePending = false,
}: {
  rowLabel: string;
  deleteLabel: string;
  deletable: boolean;
  unarchiveLabel: string;
  onMove?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  unarchivable: boolean;
  onUnarchive: () => void;
  unarchivePending?: boolean;
}) {
  const { t } = useTranslation("common");
  const reason = useAccountActionReason();
  return (
    <RowActionsMenu
      rowLabel={rowLabel}
      actions={[
        {
          id: "edit",
          label: t("edit"),
          icon: <IconPencil size={16} />,
          onClick: onEdit,
        },
        ...(onMove
          ? [
              {
                id: "move",
                label: t("moveTo"),
                icon: <IconArrowsMove size={16} />,
                onClick: onMove,
              },
            ]
          : []),
        {
          id: "delete",
          label: t("delete"),
          icon: <IconTrash size={16} />,
          onClick: onDelete,
          color: "red",
          disabled: !deletable,
          disabledReason: reason(deleteLabel),
          separatorBefore: true,
        },
        {
          id: "unarchive",
          label: t("unarchive"),
          icon: <IconArchiveOff size={16} />,
          onClick: onUnarchive,
          color: "blue",
          disabled: !unarchivable || unarchivePending,
          disabledReason: unarchivePending
            ? t("unarchiving")
            : reason(unarchiveLabel),
        },
      ]}
    />
  );
}

export function ActiveAccountTreeActionsCell({
  rowLabel,
  categoryType,
  onAddAccount,
  onAddGroup,
  archiveLabel,
  deleteLabel,
  archivable,
  deletable,
  onMove,
  onEdit,
  onArchive,
  onDelete,
}: {
  rowLabel: string;
  categoryType?: "INCOME" | "EXPENSE";
  onAddAccount?: () => void;
  onAddGroup?: () => void;
  archiveLabel: string;
  deleteLabel: string;
  archivable: boolean;
  deletable: boolean;
  onMove?: () => void;
  onEdit: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("common");
  const reason = useAccountActionReason();
  return (
    <RowActionsMenu
      rowLabel={rowLabel}
      actions={[
        {
          id: "edit",
          label: t("edit"),
          icon: <IconPencil size={16} />,
          onClick: onEdit,
        },
        ...(onMove
          ? [
              {
                id: "move",
                label: t("moveTo"),
                icon: <IconArrowsMove size={16} />,
                onClick: onMove,
              },
            ]
          : []),
        ...(onAddAccount && onAddGroup
          ? [
              {
                id: "add-account",
                label:
                  categoryType === "INCOME"
                    ? t("income")
                    : categoryType === "EXPENSE"
                      ? t("expense")
                      : t("addAccount"),
                icon: <IconPlus size={16} />,
                onClick: onAddAccount,
              },
              {
                id: "add-group",
                label: t("addGroup"),
                icon: <IconPlus size={16} />,
                onClick: onAddGroup,
              },
            ]
          : []),
        {
          id: "archive",
          label: t("archive"),
          icon: <IconArchive size={16} />,
          onClick: onArchive,
          color: "yellow",
          disabled: !archivable,
          disabledReason: reason(archiveLabel),
          separatorBefore: true,
        },
        {
          id: "delete",
          label: t("delete"),
          icon: <IconTrash size={16} />,
          onClick: onDelete,
          color: "red",
          disabled: !deletable,
          disabledReason: reason(deleteLabel),
        },
      ]}
    />
  );
}
