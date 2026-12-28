import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useMemo, useRef } from "react";
import { Badge } from "@mantine/core";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import { useCanEditBook } from "@/components/book-role";
import { rowActionsColumnProps } from "@/components/grid/row-actions-menu";
import type { OrganizeDisplayRow } from "@/shared/hierarchy-organize/tree";
import type {
  OrganizeNode,
  OrganizeNodeRef,
  OrganizeActionAvailability,
} from "@/shared/hierarchy-organize/types";
import { OpenLedgerAction, OrganizerRowActions } from "./organizer-row-actions";
import type { Organizer } from "./use-organizer";
import type { HierarchyManagement, HierarchyCreation } from "./management";
import type { LifecycleDialog } from "./lifecycle-dialogs";

type ColumnOptions = {
  organizer: Organizer;
  blocked: boolean;
  management?: HierarchyManagement;
  creation?: HierarchyCreation;
  onMoveItems: (items: OrganizeNodeRef[]) => void;
  onLifecycle: (dialog: LifecycleDialog) => void;
};

function statusColumns(
  kind: Organizer["kind"],
  t: TFunction<"common">,
): ColDef<OrganizeDisplayRow>[] {
  if (kind === "assetClasses") return [];
  return [
    {
      headerName: t("type"),
      width: 135,
      valueGetter: ({ data }) =>
        data?.nodeType === "accountGroup"
          ? t("group")
          : kind === "categories"
            ? t("category")
            : t("account"),
    },
    {
      headerName: t("status"),
      width: 125,
      cellRenderer: ({ data }: ICellRendererParams<OrganizeDisplayRow>) =>
        data?.isActive === false ? (
          <Badge color="gray" variant="light">
            {t("archived")}
          </Badge>
        ) : null,
    },
  ];
}

function OrganizerActionsCell({
  node,
  kind,
  ledgerOnly,
  availability,
  blocked,
  management,
  creation,
  onMoveItems,
  onLifecycle,
  onUnarchive,
}: Omit<ColumnOptions, "organizer"> & {
  node: OrganizeNode;
  kind: Organizer["kind"];
  ledgerOnly: boolean;
  availability?: OrganizeActionAvailability;
  onUnarchive: () => void;
}) {
  const { t } = useTranslation("common");
  const openLedger = management?.onOpenLeaf;
  const ledgerAction =
    kind === "categories" && node.nodeType === "account" && openLedger ? (
      <OpenLedgerAction
        name={node.name}
        blocked={blocked}
        onClick={() => openLedger(node.id)}
      />
    ) : null;
  if (ledgerOnly) return ledgerAction;
  const canAddChild =
    node.nodeType === "assetClass" ||
    (node.nodeType === "accountGroup" && node.isActive);
  return (
    <OrganizerRowActions
      node={node}
      isCategory={kind === "categories"}
      ledgerAction={ledgerAction}
      availability={availability}
      blocked={blocked}
      onMove={() => onMoveItems([node])}
      addChildLabel={creation ? t("addAccount") : management?.addChildLabel}
      onEdit={management ? () => management.onEdit(node) : undefined}
      onAddChild={
        (management || creation) && canAddChild
          ? () => (creation ?? management)?.onAddChild(node)
          : undefined
      }
      onAddGroup={
        (creation?.onAddGroup || management?.onAddGroup) &&
        node.nodeType === "accountGroup" &&
        node.isActive
          ? () => (creation ?? management)?.onAddGroup?.(node)
          : undefined
      }
      onArchive={() => onLifecycle({ action: "archive", node })}
      onDelete={() => onLifecycle({ action: "delete", node })}
      onUnarchive={onUnarchive}
    />
  );
}

export function useOrganizerColumns({
  organizer,
  blocked,
  management,
  creation,
  onMoveItems,
  onLifecycle,
}: ColumnOptions) {
  // Read current callbacks without rebuilding columns for selection or drag hints.
  const current = useRef({
    organizer,
    creation,
    onMoveItems,
    onLifecycle,
  });
  current.current = {
    organizer,
    creation,
    onMoveItems,
    onLifecycle,
  };
  const { t } = useTranslation("common");
  // useBookColumns removes the editing column for Viewers. Keep navigation
  // in a compact column that can only render the ledger button.
  const canEdit = useCanEditBook();
  const ledgerOnly =
    !canEdit && organizer.kind === "categories" && !!management?.onOpenLeaf;
  const supportsCreation = !!creation;
  const width = ledgerOnly
    ? rowActionsColumnProps.width
    : supportsCreation
      ? 176
      : management
        ? organizer.kind === "categories"
          ? 200
          : 144
        : 120;
  return useMemo<ColDef<OrganizeDisplayRow>[]>(
    () => [
      ...(management?.columns ?? []),
      ...statusColumns(organizer.kind, t),
      {
        ...rowActionsColumnProps,
        colId: ledgerOnly ? "ledger" : "actions",
        width,
        minWidth: width,
        maxWidth: width,
        pinned: "right",
        cellRenderer: ({ data }: ICellRendererParams<OrganizeDisplayRow>) =>
          data ? (
            <OrganizerActionsCell
              node={{ ...data, parentId: data.parentId ?? null }}
              kind={organizer.kind}
              ledgerOnly={ledgerOnly}
              availability={organizer.snapshot?.actionAvailability[data.id]}
              blocked={blocked}
              management={management}
              creation={current.current.creation}
              onMoveItems={(items) => current.current.onMoveItems(items)}
              onLifecycle={(dialog) => current.current.onLifecycle(dialog)}
              onUnarchive={() =>
                void current.current.organizer.submitState.runSubmit(() =>
                  current.current.organizer.performLifecycle("unarchive", data),
                )
              }
            />
          ) : null,
      },
    ],
    [
      blocked,
      ledgerOnly,
      t,
      organizer.kind,
      organizer.snapshot?.actionAvailability,
      management,
      width,
    ],
  );
}
