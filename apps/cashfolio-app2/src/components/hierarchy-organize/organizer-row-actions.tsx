import { useTranslation } from "react-i18next";
import { useAccountActionReason } from "@/components/account-tree/use-account-action-reason";
import { ActionIcon, Group, Tooltip } from "@mantine/core";
import {
  IconArchive,
  IconArchiveOff,
  IconArrowsMove,
  IconBook2,
  IconTrash,
  IconPencil,
  IconPlus,
} from "@tabler/icons-react";
import type {
  OrganizeActionAvailability,
  OrganizeNode,
} from "@/shared/hierarchy-organize/types";
import styles from "./organizer.module.css";

export function OpenLedgerAction({
  name,
  blocked,
  onClick,
}: {
  name: string;
  blocked: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation("common");
  const label = t("reports:openLedger");
  return (
    <Tooltip label={label}>
      <span className={styles.ledgerAction}>
        <ActionIcon
          variant="subtle"
          size="sm"
          color="blue"
          aria-label={t("actionFor", { action: label, name })}
          disabled={blocked}
          onClick={(event) => {
            if (event.detail < 2) onClick();
          }}
        >
          <IconBook2 size={16} />
        </ActionIcon>
      </span>
    </Tooltip>
  );
}

export function OrganizerRowActions({
  node,
  isCategory = false,
  onOpenLedger,
  availability,
  blocked,
  onMove,
  onArchive,
  onUnarchive,
  onDelete,
  onEdit,
  onAddChild,
  onAddGroup,
  addChildLabel,
}: {
  node: OrganizeNode;
  isCategory?: boolean;
  onOpenLedger?: () => void;
  availability?: OrganizeActionAvailability;
  blocked: boolean;
  onMove: () => void;
  onArchive: () => void;
  onUnarchive: () => void;
  onDelete: () => void;
  onEdit?: () => void;
  onAddChild?: () => void;
  onAddGroup?: () => void;
  addChildLabel?: string;
}) {
  const { t } = useTranslation("common");
  const reason = useAccountActionReason(isCategory ? "categories" : "accounts");
  const deleteReason = reason(availability?.deleteDisabledReason);
  const statusAction = node.isActive ? t("archive") : t("unarchive");
  const statusEnabled = node.isActive
    ? availability?.archivable
    : availability?.unarchivable;
  const statusReason = reason(
    node.isActive
      ? availability?.archiveDisabledReason
      : availability?.unarchiveDisabledReason,
  );
  return (
    <Group gap={4} wrap="nowrap" h="100%" align="center">
      <Tooltip label={t("moveTo")}>
        <span style={{ display: "inline-flex" }}>
          <ActionIcon
            variant="subtle"
            size="sm"
            color="blue"
            aria-label={t("moveName", { name: node.name })}
            disabled={blocked}
            onClick={onMove}
          >
            <IconArrowsMove size={16} />
          </ActionIcon>
        </span>
      </Tooltip>
      {[
        { label: t("edit"), icon: <IconPencil size={16} />, onClick: onEdit },
        {
          label:
            addChildLabel ??
            (node.nodeType === "assetClass" ? t("addChild") : t("addCategory")),
          icon: <IconPlus size={16} />,
          onClick: onAddChild,
        },
        {
          label: t("addGroup"),
          icon: <IconPlus size={16} />,
          onClick: onAddGroup,
        },
      ]
        .filter((action) => action.onClick)
        .map((action) => (
          <Tooltip key={action.label} label={action.label}>
            <span style={{ display: "inline-flex" }}>
              <ActionIcon
                variant="subtle"
                size="sm"
                color="blue"
                aria-label={t("actionFor", {
                  action: action.label,
                  name: node.name,
                })}
                disabled={blocked}
                onClick={action.onClick}
              >
                {action.icon}
              </ActionIcon>
            </span>
          </Tooltip>
        ))}
      {onOpenLedger && (
        <OpenLedgerAction
          name={node.name}
          blocked={blocked}
          onClick={onOpenLedger}
        />
      )}
      {node.nodeType !== "assetClass" && (
        <Tooltip label={statusReason ?? statusAction}>
          <span style={{ display: "inline-flex" }}>
            <ActionIcon
              variant="subtle"
              size="sm"
              color={node.isActive ? "yellow" : "blue"}
              aria-label={
                node.isActive
                  ? t("archiveName", { name: node.name })
                  : t("unarchiveName", { name: node.name })
              }
              aria-description={statusReason}
              disabled={blocked || !statusEnabled}
              onClick={node.isActive ? onArchive : onUnarchive}
            >
              {node.isActive ? (
                <IconArchive size={16} />
              ) : (
                <IconArchiveOff size={16} />
              )}
            </ActionIcon>
          </span>
        </Tooltip>
      )}
      <Tooltip label={deleteReason ?? t("delete")}>
        <span style={{ display: "inline-flex" }}>
          <ActionIcon
            variant="subtle"
            size="sm"
            color="red"
            aria-label={t("deleteName", { name: node.name })}
            aria-description={deleteReason}
            disabled={blocked || !availability?.deletable}
            onClick={onDelete}
          >
            <IconTrash size={16} />
          </ActionIcon>
        </span>
      </Tooltip>
    </Group>
  );
}
