import { useTranslation } from "react-i18next";
import { Button, Checkbox, Group, Text, Tooltip } from "@mantine/core";
import {
  bulkDisabledReason,
  bulkLifecycleAvailability,
  bulkStatusAction,
} from "./lifecycle";
import type {
  OrganizeNodeRef,
  OrganizeLifecycleAction,
} from "@/shared/hierarchy-organize/types";
import type { Organizer } from "./use-organizer";
import styles from "./organizer.module.css";

export function OrganizerToolbar({
  selectedCount,
  selected,
  roots,
  onMove,
  onClear,
  onBulkLifecycle,
  blocked,
  dragging,
  hint,
  message,
  organizer,
  hiddenResults,
  showArchived,
  onVisibility,
  supportsArchived = true,
}: {
  selectedCount: number;
  selected: OrganizeNodeRef[];
  onBulkLifecycle: (action: OrganizeLifecycleAction) => void;
  roots: OrganizeNodeRef[];
  onMove: () => void;
  onClear: () => void;
  blocked: boolean;
  dragging: boolean;
  hint: string;
  message: string;
  organizer: Pick<
    Organizer,
    "pending" | "submitState" | "kind" | "snapshot" | "supportsBulkLifecycle"
  >;
  hiddenResults: number;
  showArchived: boolean;
  onVisibility: (value: boolean) => void;
  supportsArchived?: boolean;
}) {
  const { t } = useTranslation("common");
  const groups = selected.filter(
    (node) => node.nodeType === "accountGroup",
  ).length;
  const accounts = selected.length - groups;
  const status =
    hint ||
    (organizer.pending
      ? organizer.submitState.isWaiting
        ? t("mutation:waiting")
        : t("mutation:saving")
      : message);
  const instruction =
    status ||
    (organizer.kind === "assetClasses"
      ? t("organize:dragClasses")
      : t("organize:dragGroups"));
  return (
    <Group justify="space-between" mb="sm" className={styles.selectionBar}>
      {selectedCount ? (
        <Group
          role="toolbar"
          aria-label={
            organizer.kind === "accounts"
              ? t("organize:accountsActions")
              : organizer.kind === "categories"
                ? t("organize:categoriesActions")
                : t("organize:classesActions")
          }
          gap="xs"
        >
          <Text size="sm" role="status">
            {organizer.kind === "assetClasses"
              ? t("organize:classesSelected", { count: roots.length })
              : t("organize:selected", {
                  groups: t("organize:groups", { count: groups }),
                  items:
                    organizer.kind === "categories"
                      ? t("organize:categories", { count: accounts })
                      : t("organize:accounts", { count: accounts }),
                })}
          </Text>
          <Button
            size="sm"
            disabled={!roots.length || blocked || dragging}
            onClick={onMove}
          >
            {t("moveTo")}
          </Button>
          {organizer.kind === "accounts" && organizer.supportsBulkLifecycle && (
            <BulkLifecycleActions
              snapshot={organizer.snapshot}
              selected={selected}
              disabled={blocked || dragging}
              onAction={onBulkLifecycle}
            />
          )}
          <Button
            size="sm"
            variant="subtle"
            disabled={!selectedCount || blocked || dragging}
            onClick={onClear}
          >
            {t("clearSelection")}
          </Button>
        </Group>
      ) : (
        <Text
          size="sm"
          c="dimmed"
          flex={1}
          miw={0}
          truncate="end"
          title={instruction}
        >
          {instruction}
        </Text>
      )}
      <Group
        gap="sm"
        wrap="nowrap"
        style={{
          flex: selectedCount ? "1 1 160px" : "0 1 auto",
          minWidth: selectedCount ? 160 : undefined,
          maxWidth: selectedCount ? undefined : "50%",
        }}
      >
        {selectedCount > 0 && (
          <Text
            size="sm"
            c="dimmed"
            role="status"
            flex={1}
            miw={0}
            truncate="end"
            title={status || undefined}
          >
            {status}
          </Text>
        )}
        {hiddenResults > 0 && (
          <Text
            size="sm"
            c="dimmed"
            flex={1}
            miw={0}
            truncate="end"
            title={t("organize:hidden")}
          >
            {t("organize:hidden")}
          </Text>
        )}
        {supportsArchived && (
          <Checkbox
            label={t("showArchived")}
            style={{ flexShrink: 0 }}
            checked={showArchived}
            disabled={blocked || dragging}
            onChange={(event) => onVisibility(event.currentTarget.checked)}
          />
        )}
      </Group>
    </Group>
  );
}

function BulkLifecycleActions({
  snapshot,
  selected,
  disabled,
  onAction,
}: {
  snapshot: Organizer["snapshot"];
  selected: OrganizeNodeRef[];
  disabled: boolean;
  onAction: (action: OrganizeLifecycleAction) => void;
}) {
  const { t } = useTranslation("mutation");
  const statusAction = bulkStatusAction(snapshot, selected);
  const actions = [
    statusAction === "archive"
      ? { action: statusAction, label: t("common:archive"), color: "yellow" }
      : { action: statusAction, label: t("common:unarchive"), color: "blue" },
    { action: "delete", label: t("common:delete"), color: "red" },
  ] as const;
  return actions.map(({ action, label, color }) => {
    const available = bulkLifecycleAvailability(snapshot, selected, action);
    const reason = bulkDisabledReason(available.error, t);
    return (
      <Tooltip
        key={action}
        label={reason ?? label}
        multiline
        maw="min(24rem, 90vw)"
        className={styles.actionTooltip}
      >
        <span>
          <Button
            size="sm"
            variant="light"
            color={color}
            aria-description={reason}
            disabled={!available.enabled || disabled}
            onClick={() => onAction(action)}
          >
            {label}
          </Button>
        </span>
      </Tooltip>
    );
  });
}
