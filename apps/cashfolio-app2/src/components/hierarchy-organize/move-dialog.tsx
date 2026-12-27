import { isClassNameConflict } from "@/shared/classification/classification-errors";
import type { DisplayLanguage } from "@/i18n";
import { moveError } from "./move-error";
import { useTranslation } from "react-i18next";
import { moveSummary } from "./move-summary";
import {
  Alert,
  Button,
  Group,
  Input,
  Modal,
  Select,
  SegmentedControl,
  Stack,
  Text,
} from "@mantine/core";
import { useId, useMemo, useState } from "react";
import type { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import { MutationSubmitFeedback } from "@/components/dialogs/mutation-submit-feedback";
import { GroupTreeSelect } from "@/components/account-tree/group-tree-select";
import {
  moveDestinationGroups,
  TOP_LEVEL_DESTINATION,
} from "./move-destinations";
import {
  descendants,
  compareOrganizeNodes,
  normalizeOrganizeSelection,
} from "@/shared/hierarchy-organize/tree";
import { planOrganizeMove } from "@/shared/hierarchy-organize/move";
import type {
  OrganizeMove,
  OrganizeNode,
  OrganizeNodeRef,
  OrganizePlacement,
} from "@/shared/hierarchy-organize/types";

type MoveDialogProps = {
  labels?: ReadonlyMap<string, string>;
  enabledLanguages?: DisplayLanguage[];
  nodes: OrganizeNode[];
  showArchived?: boolean;
  items?: OrganizeNodeRef[];
  pending: boolean;
  blocked?: boolean;
  initialLoad?: {
    loading: boolean;
    error?: string;
    onRetry: () => void;
  };
  submission?: {
    state: ReturnType<typeof useDialogSubmitState>;
    onRefreshConstraints: () => Promise<void>;
    retryDisabled: boolean;
  };
  onClose: () => void;
  onMove: (move: OrganizeMove) => Promise<boolean | undefined>;
  isCategory?: boolean;
};

export function MoveDialog(props: MoveDialogProps) {
  const { t } = useTranslation("common");
  const recovery =
    props.submission?.state.refreshError === "afterCommit"
      ? props.submission.state
      : undefined;
  const dismissible = !props.pending && !recovery;
  // Keep the shell mounted so Mantine captures the trigger on opening and
  // returns focus on closing; reset destination choices with the content.
  return (
    <Modal
      opened={!!props.items}
      onClose={props.onClose}
      title={t("moveTo")}
      closeOnEscape={dismissible}
      closeOnClickOutside={dismissible}
      withCloseButton={dismissible}
      aria-busy={props.initialLoad?.loading || undefined}
    >
      {props.items &&
        (recovery ? (
          <Stack>
            <Alert color="yellow" role="alert">
              {t("organize:refreshAfterSave")}
            </Alert>
            <Button
              loading={recovery.isRefreshing}
              disabled={props.pending}
              onClick={async () => {
                if (await recovery.refreshConstraints()) props.onClose();
              }}
            >
              {t("mutation:refresh")}
            </Button>
          </Stack>
        ) : props.initialLoad ? (
          <Stack>
            {props.initialLoad.error && (
              <Alert color="red" role="alert">
                {t("mutation:loadHierarchy")}
                <Button variant="subtle" onClick={props.initialLoad.onRetry}>
                  {t("mutation:retry")}
                </Button>
              </Alert>
            )}
            <Group justify="flex-end">
              <Button variant="default" onClick={props.onClose}>
                {t("cancel")}
              </Button>
            </Group>
          </Stack>
        ) : (
          <MoveDialogContent {...props} items={props.items} />
        ))}
    </Modal>
  );
}

function MoveDialogContent({
  labels,
  enabledLanguages,
  nodes,
  showArchived = true,
  items,
  pending,
  blocked = pending,
  submission,
  onClose,
  onMove,
  isCategory,
}: MoveDialogProps & { items: OrganizeNodeRef[] }) {
  const { t } = useTranslation("common");
  const positionLabelId = useId();
  const [parent, setParent] = useState<string | null>(null);
  const [placement, setPlacement] = useState<OrganizePlacement>("last");
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const available = items.filter((item) =>
    nodes.some(
      (node) => node.id === item.id && node.nodeType === item.nodeType,
    ),
  );
  const missing = available.length !== items.length;
  const roots = normalizeOrganizeSelection(nodes, available);
  const included = new Set(
    roots.flatMap((node) => [...descendants(nodes, node.id)]),
  );
  const archivedDescendants = nodes.filter(
    (node) =>
      included.has(node.id) &&
      !roots.some((root) => root.id === node.id) &&
      node.isActive === false,
  ).length;
  const makeMove = (
    parentId: string | null,
    position = placement,
    anchor = anchorId,
  ): OrganizeMove => ({
    items,
    parentId,
    placement: position,
    ...(anchor ? { anchorId: anchor } : {}),
  });
  const destinations = useMemo(
    () => moveDestinationGroups(nodes, items, showArchived, t, labels),
    [nodes, items, showArchived, t, labels],
  );
  // Mantine refreshes search text on ID changes only. A stale move can
  // reload a different label for the same destination while the dialog stays open.
  const destinationValue = parent ?? TOP_LEVEL_DESTINATION;
  const destinationLabel = destinations.find(
    (option) => option.value === destinationValue,
  )?.treeLabel;
  const [destinationQuery, setDestinationQuery] = useState<string>();
  const anchors = nodes
    .filter(
      (node) =>
        node.parentId === parent &&
        !included.has(node.id) &&
        (showArchived || node.isActive !== false),
    )
    .sort(compareOrganizeNodes)
    .filter((node) => {
      try {
        planOrganizeMove(nodes, makeMove(parent, "before", node.id));
        return true;
      } catch (error) {
        return isClassNameConflict(error);
      }
    })
    .map((node) => ({
      value: node.id,
      label:
        node.isActive === false
          ? t("organize:archivedName", { name: node.name })
          : (labels?.get(node.id) ?? node.name),
    }));
  const { t: translateError } = useTranslation("mutation");
  const preview = useMemo(() => {
    if (missing) return { effect: "", error: t("organize:missing") };
    try {
      const next = planOrganizeMove(
        nodes,
        {
          items,
          parentId: parent,
          placement,
          ...(anchorId ? { anchorId } : {}),
        },
        enabledLanguages,
      );
      return { effect: moveSummary(nodes, next, t), error: undefined };
    } catch (error) {
      return {
        effect: "",
        error: moveError(error, translateError, isCategory),
      };
    }
  }, [
    nodes,
    items,
    parent,
    placement,
    anchorId,
    missing,
    isCategory,
    translateError,
    enabledLanguages,
    t,
  ]);
  const submitMove = async () => {
    if (preview.error || blocked) return;
    if (await onMove(makeMove(parent))) onClose();
  };
  const summary = {
    selection: t("organize:selection", { count: roots.length }),
    descendants: t("organize:descendants", {
      count: included.size - roots.length,
    }),
  };
  return (
    <Stack>
      <Text>
        {archivedDescendants
          ? t("organize:summaryArchived", {
              ...summary,
              archived: archivedDescendants,
            })
          : t("organize:summary", summary)}
      </Text>
      <GroupTreeSelect
        label={t("organize:destination")}
        searchable
        allowDeselect={false}
        groups={destinations}
        value={destinationValue}
        searchValue={destinationQuery ?? destinationLabel ?? ""}
        onSearchChange={(text) =>
          setDestinationQuery(text === destinationLabel ? undefined : text)
        }
        disabled={blocked}
        onChange={(value) => {
          setParent(value === TOP_LEVEL_DESTINATION ? null : value);
          setAnchorId(null);
        }}
      />
      <Stack gap={4}>
        <Input.Label id={positionLabelId}>{t("organize:position")}</Input.Label>
        <SegmentedControl<OrganizePlacement>
          aria-labelledby={positionLabelId}
          fullWidth
          value={placement}
          disabled={blocked}
          data={[
            { value: "first", label: t("organize:first") },
            { value: "last", label: t("organize:last") },
            {
              value: "before",
              label: t("organize:before"),
              disabled: !anchors.length,
            },
            {
              value: "after",
              label: t("organize:after"),
              disabled: !anchors.length,
            },
          ]}
          onChange={(value) => {
            setPlacement(value);
            setAnchorId(null);
          }}
        />
      </Stack>
      {(placement === "before" || placement === "after") && (
        <Select
          label={t("organize:sibling")}
          searchable
          data={anchors}
          value={anchorId}
          onChange={setAnchorId}
          disabled={blocked}
        />
      )}
      {preview.effect && <Alert color="blue">{preview.effect}</Alert>}
      {preview.error && (
        <Text c="dimmed" size="sm">
          {preview.error}
        </Text>
      )}
      {submission && (
        <MutationSubmitFeedback
          {...submission}
          onRetry={() => void submitMove()}
          retryDisabled={submission.retryDisabled || !!preview.error || blocked}
        />
      )}
      <Group justify="flex-end">
        <Button variant="default" disabled={pending} onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button
          disabled={!!preview.error || blocked}
          loading={pending}
          onClick={() => void submitMove()}
        >
          {t("organize:move")}
        </Button>
      </Group>
    </Stack>
  );
}
