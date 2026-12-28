import { displayName } from "@/shared/name-translations";
import {
  assetClassDisplayNames,
  translatedDefaults,
} from "@/shared/classification/asset-class-names";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { organizerMessage } from "./organizer-message";
import { useCanEditBook } from "@/components/book-role";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Box, Button, Text, VisuallyHidden } from "@mantine/core";
import type { GridApi, GridReadyEvent } from "ag-grid-enterprise";
import { OrganizerGrid } from "./organizer-grid";
import { useOrganizeReveal } from "./use-organize-reveal";
import {
  OrganizerLifecycleDialogs,
  type LifecycleDialog,
} from "./lifecycle-dialogs";
import { OrganizerMutationFeedback } from "./organizer-mutation-feedback";
import { OrganizerToolbar } from "./organizer-toolbar";
import { type OrganizeDisplayRow } from "@/shared/hierarchy-organize/tree";
import type { OrganizeNodeRef } from "@/shared/hierarchy-organize/types";
import { MoveDialog } from "./move-dialog";
import type { Organizer } from "./use-organizer";
import { useOrganizeDrag } from "./use-organize-drag";
import styles from "./organizer.module.css";
import type { HierarchyManagement, HierarchyCreation } from "./management";
import { useManagementFocus } from "./use-management-focus";
import { useOrganizeSelection } from "./use-organize-selection";
import {
  OrganizerBulkLifecycleDialog,
  type BulkLifecycleDialog,
} from "./bulk-lifecycle-dialog";

function regionLabel(
  kind: Organizer["kind"],
  management: boolean,
  t: TFunction<"organize">,
) {
  switch (kind) {
    case "assetClasses":
      return management ? t("classesHierarchy") : t("organizeClasses");
    case "categories":
      return management ? t("categoriesHierarchy") : t("organizeCategories");
    case "accounts":
      return management ? t("accountsHierarchy") : t("organizeAccounts");
  }
}

export function HierarchyOrganizer({
  accountBookId,
  organizer,
  renderLifecycleDialog,
  management,
  creation,
}: {
  accountBookId: string;
  organizer: Organizer;
  management?: HierarchyManagement;
  creation?: HierarchyCreation;
  renderLifecycleDialog?: (
    dialog: LifecycleDialog | undefined,
    onClose: () => void,
  ) => ReactNode;
}) {
  const supportsArchived = organizer.kind !== "assetClasses";
  const { t, i18n } = useTranslation("organize");
  const message = organizerMessage(organizer.message, t, i18n.language);
  const region = useRef<HTMLElement>(null);
  const [api, setApi] = useState<GridApi<OrganizeDisplayRow>>();
  const [dialogItems, setDialogItems] = useState<OrganizeNodeRef[]>();
  const [lifecycleDialog, setLifecycleDialog] = useState<LifecycleDialog>();
  const [bulkDialog, setBulkDialog] = useState<BulkLifecycleDialog>();
  const movementBlocked =
    organizer.blocked ||
    !!dialogItems ||
    !!lifecycleDialog ||
    !!bulkDialog ||
    !!management?.editorOpened ||
    !!creation?.editorOpened;
  useManagementFocus(region, !!management, movementBlocked);
  const nodes = useMemo(
    () => organizer.snapshot?.nodes ?? [],
    [organizer.snapshot],
  );
  const {
    rows,
    selected,
    roots,
    selectionNotice,
    showArchived,
    onSelectionChanged,
    clearSelection,
    changeArchivedVisibility,
  } = useOrganizeSelection(nodes, api, management?.showArchived);
  const { t: translateClass } = useTranslation("assetClasses");
  const labels = useMemo(
    () =>
      organizer.kind === "assetClasses"
        ? assetClassDisplayNames(
            nodes.filter((node) => node.nodeType === "assetClass"),
            translatedDefaults(translateClass),
            i18n.language,
          )
        : new Map(
            nodes.map((node) => [node.id, displayName(node, i18n.language)]),
          ),
    [nodes, organizer.kind, translateClass, i18n.language],
  );
  const displayRows = useMemo(
    () => rows.map((row) => ({ ...row, name: labels.get(row.id) ?? row.name })),
    [labels, rows],
  );
  const drag = useOrganizeDrag({
    labels,
    enabledLanguages: organizer.snapshot?.enabledLanguages,
    nodes,
    api,
    blocked: movementBlocked,
    saveMove: organizer.saveMove,
    isCategory: organizer.kind === "categories",
  });
  const onInteractionBlockedChange =
    management?.onInteractionBlockedChange ??
    creation?.onInteractionBlockedChange;
  useEffect(() => {
    onInteractionBlockedChange?.(movementBlocked || drag.dragging);
  }, [onInteractionBlockedChange, movementBlocked, drag.dragging]);
  useOrganizeReveal({ api, nodes, rows, organizer, region });
  const onGridReady = useCallback(
    ({ api }: GridReadyEvent<OrganizeDisplayRow>) => setApi(api),
    [],
  );
  const hiddenResults = organizer.revealIds.filter(
    (id) =>
      !showArchived &&
      nodes.some((node) => node.id === id && node.isActive === false),
  ).length;
  return (
    <Box
      ref={region}
      tabIndex={-1}
      component="section"
      aria-label={regionLabel(organizer.kind, !!management, t)}
      className={movementBlocked ? styles.blocked : undefined}
      data-account-book-id={accountBookId}
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minHeight: 0,
      }}
    >
      {useCanEditBook() && (
        <OrganizerToolbar
          selectedCount={selected.length}
          selected={selected}
          roots={roots}
          onMove={() => setDialogItems(roots)}
          onClear={clearSelection}
          onBulkLifecycle={(action) => {
            if (action === "unarchive")
              void organizer.submitState.runSubmit(() =>
                organizer.performBulkLifecycle(action, [...selected]),
              );
            else setBulkDialog({ action, items: [...selected] });
          }}
          blocked={movementBlocked}
          dragging={drag.dragging}
          hint={drag.hint}
          message={message}
          organizer={organizer}
          hiddenResults={hiddenResults}
          showArchived={showArchived}
          supportsArchived={supportsArchived && !management}
          onVisibility={changeArchivedVisibility}
        />
      )}
      {!dialogItems && !lifecycleDialog && !bulkDialog && (
        <OrganizerMutationFeedback organizer={organizer} />
      )}
      <VisuallyHidden role="status" aria-live="polite">
        {!management && t("mode")} {selectionNotice} {message}{" "}
        {hiddenResults > 0 && t("hiddenCount", { count: hiddenResults })}
      </VisuallyHidden>
      {!rows.length && (
        <Text size="sm" c="dimmed">
          {showArchived || !supportsArchived || management ? (
            organizer.kind === "assetClasses" ? (
              t("noClasses")
            ) : organizer.kind === "categories" ? (
              t("noCategories")
            ) : (
              t("noAccounts")
            )
          ) : (
            <>
              {organizer.kind === "categories"
                ? t("noActiveCategories")
                : t("noActiveAccounts")}{" "}
              <Button
                variant="subtle"
                size="compact-sm"
                onClick={() => changeArchivedVisibility(true)}
              >
                {t("common:showArchived")}
              </Button>
            </>
          )}
        </Text>
      )}
      <OrganizerGrid
        rows={displayRows}
        api={api}
        organizer={organizer}
        management={management}
        creation={creation}
        drag={drag}
        blocked={management ? movementBlocked : organizer.blocked}
        onGridReady={onGridReady}
        onSelectionChanged={onSelectionChanged}
        onMoveItems={setDialogItems}
        onLifecycle={setLifecycleDialog}
      />
      <MoveDialog
        labels={labels}
        enabledLanguages={organizer.snapshot?.enabledLanguages}
        nodes={nodes}
        showArchived={showArchived}
        items={dialogItems}
        pending={organizer.pending}
        blocked={organizer.blocked}
        submission={{
          state: organizer.submitState,
          onRefreshConstraints: organizer.refresh,
          retryDisabled: organizer.retryDisabled,
        }}
        onClose={() => setDialogItems(undefined)}
        onMove={organizer.saveMove}
        isCategory={organizer.kind === "categories"}
      />
      <OrganizerBulkLifecycleDialog
        dialog={bulkDialog}
        organizer={organizer}
        onClose={() => setBulkDialog(undefined)}
      />
      {renderLifecycleDialog ? (
        renderLifecycleDialog(lifecycleDialog, () =>
          setLifecycleDialog(undefined),
        )
      ) : (
        <OrganizerLifecycleDialogs
          dialog={lifecycleDialog}
          organizer={organizer}
          onClose={() => setLifecycleDialog(undefined)}
        />
      )}
    </Box>
  );
}
