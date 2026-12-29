import { useTranslation } from "react-i18next";
import { useBookColumns, useCanEditBook } from "@/components/book-role";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type {
  GridApi,
  GridOptions,
  GridReadyEvent,
  SelectionChangedEvent,
} from "ag-grid-enterprise";
import { DataGrid } from "@/components/grid/data-grid";
import type { OrganizeDisplayRow } from "@/shared/hierarchy-organize/tree";
import type { OrganizeNodeRef } from "@/shared/hierarchy-organize/types";
import type { Organizer } from "./use-organizer";
import type { useOrganizeDrag } from "./use-organize-drag";
import type { LifecycleDialog } from "./lifecycle-dialogs";
import styles from "./organizer.module.css";
import type { HierarchyManagement, HierarchyCreation } from "./management";
import { useOrganizerColumns } from "./organizer-columns";

// Hint updates must not reconfigure the tree column or recreate its controls.
const gridOptions: GridOptions<OrganizeDisplayRow> = {
  // AG Grid starts its own timer before drop validation, even for unmanaged
  // drags. Use the maximum browser timeout so only valid inside hovers expand.
  rowDragInsertDelay: 2_147_483_647,
  rowClass: styles.organizerRow,
  suppressNoRowsOverlay: true,
  defaultColDef: { sortable: false, filter: false, resizable: true },
  autoGroupColumnDef: {
    field: "name",
    initialFlex: 1,
    minWidth: 280,
    rowDrag: ({ data }) => !!data,
    cellRendererParams: { suppressCount: true },
  },
  getRowId: ({ data }) => data.id,
  rowSelection: {
    mode: "multiRow",
    groupSelects: "self",
    headerCheckbox: false,
    enableClickSelection: false,
  },
  selectionColumnDef: { pinned: "left", width: 48, resizable: false },
};

export function OrganizerGrid({
  rows,
  api,
  organizer,
  drag,
  blocked,
  onGridReady,
  onSelectionChanged,
  onMoveItems,
  onLifecycle,
  management,
  creation,
}: {
  rows: OrganizeDisplayRow[];
  api?: GridApi<OrganizeDisplayRow>;
  organizer: Organizer;
  drag: ReturnType<typeof useOrganizeDrag>;
  blocked: boolean;
  onGridReady: (event: GridReadyEvent<OrganizeDisplayRow>) => void;
  onSelectionChanged: (
    event: SelectionChangedEvent<OrganizeDisplayRow>,
  ) => void;
  onMoveItems: (items: OrganizeNodeRef[]) => void;
  onLifecycle: (dialog: LifecycleDialog) => void;
  management?: HierarchyManagement;
  creation?: HierarchyCreation;
}) {
  const { t } = useTranslation("organize");
  const autoGroupColumnDef = useMemo(
    () => ({ ...gridOptions.autoGroupColumnDef, headerName: t("name") }),
    [t],
  );
  const canEdit = useCanEditBook();
  const expansion = useRef(new Map<string, boolean>());
  const organizerRef = useRef(organizer);
  organizerRef.current = organizer;
  const managementRef = useRef(management);
  managementRef.current = management;
  const columnDefs = useOrganizerColumns({
    organizer,
    management,
    creation,
    blocked: blocked || drag.dragging,
    onMoveItems,
    onLifecycle,
  });
  const rowClassRules = useMemo<
    GridOptions<OrganizeDisplayRow>["rowClassRules"]
  >(
    () => ({
      [styles.recent]: ({ data }) =>
        !!data && organizer.revealIds.includes(data.id),
      [styles.archived]: ({ data }) => !!data && data.isActive === false,
    }),
    [organizer.revealIds],
  );
  const isGroupOpenByDefault = useCallback<
    NonNullable<GridOptions<OrganizeDisplayRow>["isGroupOpenByDefault"]>
  >(
    (params) =>
      expansion.current.get(params.rowNode.id!) ??
      managementRef.current?.expansion?.isGroupOpenByDefault(params) ??
      (managementRef.current && organizerRef.current.kind === "assetClasses"
        ? true
        : params.rowNode.level === 0),
    [],
  );
  const onRowGroupOpened = useCallback<
    NonNullable<GridOptions<OrganizeDisplayRow>["onRowGroupOpened"]>
  >((event) => {
    const { node } = event;
    if (node.id) expansion.current.set(node.id, !!node.expanded);
    managementRef.current?.expansion?.onRowGroupOpened(event);
  }, []);
  useEffect(() => {
    api?.forEachNode((node) => {
      const expanded = expansion.current.get(node.id!);
      if (node.group && expanded !== undefined && node.expanded !== expanded)
        node.setExpanded(expanded);
    });
  }, [api, rows]);
  return (
    <DataGrid
      {...gridOptions}
      autoGroupColumnDef={autoGroupColumnDef}
      rowSelection={canEdit ? gridOptions.rowSelection : undefined}
      suppressRowDrag={!canEdit}
      containerStyle={{ flex: 1, minHeight: 200 }}
      rowData={rows}
      columnDefs={useBookColumns(columnDefs)}
      treeData
      treeDataParentIdField="parentId"
      groupDefaultExpanded={1}
      isGroupOpenByDefault={isGroupOpenByDefault}
      onRowGroupOpened={onRowGroupOpened}
      onGridReady={(event) => {
        if (management)
          event.api.setGridAriaProperty(
            "label",
            organizer.kind === "categories"
              ? t("categoriesLabel")
              : t("classesLabel"),
          );
        onGridReady(event);
      }}
      onRowDoubleClicked={({ data, event }) => {
        if (
          blocked ||
          !data ||
          data.nodeType !== "account" ||
          (event?.target instanceof Element &&
            event.target.closest(".actions-cell"))
        )
          return;
        managementRef.current?.onOpenLeaf?.(data.id);
      }}
      onSelectionChanged={onSelectionChanged}
      rowDragMultiRow
      rowDragManaged={false}
      suppressMoveWhenRowDragging
      rowDragText={drag.dragText}
      isRowValidDropPosition={drag.validateDrop}
      onRowDragEnd={canEdit ? drag.finish : undefined}
      onRowDragLeave={drag.leave}
      onRowDragCancel={drag.cancel}
      onBodyScroll={drag.onBodyScroll}
      rowClassRules={rowClassRules}
    />
  );
}
