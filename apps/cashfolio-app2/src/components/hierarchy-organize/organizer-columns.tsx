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
      colId: "type",
      headerName: t("type"),
      initialWidth: 135,
      valueGetter: ({ data }) =>
        data?.nodeType === "accountGroup"
          ? t("group")
          : kind === "categories"
            ? t("category")
            : t("account"),
    },
    {
      colId: "status",
      headerName: t("status"),
      initialWidth: 125,
      cellRenderer: ({ data }: ICellRendererParams<OrganizeDisplayRow>) =>
        data?.isActive === false ? (
          <Badge color="gray" variant="light">
            {t("archived")}
          </Badge>
        ) : null,
    },
  ];
}

function viewerLedgerColumn(
  openLedger: (id: string) => void,
  blocked: boolean,
): ColDef<OrganizeDisplayRow> {
  return {
    ...rowActionsColumnProps,
    colId: "ledger",
    pinned: "right",
    cellRenderer: ({ data }: ICellRendererParams<OrganizeDisplayRow>) =>
      data?.nodeType === "account" ? (
        <OpenLedgerAction
          name={data.name}
          blocked={blocked}
          onClick={() => openLedger(data.id)}
        />
      ) : null,
  };
}

function OrganizerActionsCell({
  node,
  kind,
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
  availability?: OrganizeActionAvailability;
  onUnarchive: () => void;
}) {
  const { t } = useTranslation("common");
  const openLedger = management?.onOpenLeaf;
  const canAddChild =
    node.nodeType === "assetClass" ||
    (node.nodeType === "accountGroup" && node.isActive);
  return (
    <OrganizerRowActions
      node={node}
      isCategory={kind === "categories"}
      onOpenLedger={
        kind === "categories" && node.nodeType === "account" && openLedger
          ? () => openLedger(node.id)
          : undefined
      }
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

function actionColumnWidth({ creation, management, organizer }: ColumnOptions) {
  if (creation) return 176;
  if (!management) return 120;
  return organizer.kind === "categories" ? 200 : 144;
}

export function useOrganizerColumns(options: ColumnOptions) {
  const { organizer, blocked, management } = options;
  // Read current callbacks without rebuilding columns for selection or drag hints.
  const current = useRef(options);
  current.current = options;
  const { t } = useTranslation("common");
  const canEdit = useCanEditBook();
  const width = actionColumnWidth(options);
  const openLedger =
    organizer.kind === "categories" ? management?.onOpenLeaf : undefined;
  return useMemo<ColDef<OrganizeDisplayRow>[]>(
    () => [
      ...(management?.columns ?? []),
      ...statusColumns(organizer.kind, t),
      // useBookColumns removes the editing column for Viewers.
      ...(!canEdit && openLedger
        ? [viewerLedgerColumn(openLedger, blocked)]
        : []),
      {
        ...rowActionsColumnProps,
        colId: "actions",
        width,
        minWidth: width,
        maxWidth: width,
        pinned: "right",
        cellRenderer: ({ data }: ICellRendererParams<OrganizeDisplayRow>) =>
          data ? (
            <OrganizerActionsCell
              node={{ ...data, parentId: data.parentId ?? null }}
              kind={organizer.kind}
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
      canEdit,
      openLedger,
      t,
      organizer.kind,
      organizer.snapshot?.actionAvailability,
      management,
      width,
    ],
  );
}
