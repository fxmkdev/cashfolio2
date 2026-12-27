import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { GridApi, SelectionChangedEvent } from "ag-grid-enterprise";
import {
  normalizeOrganizeSelection,
  organizeDisplayRows,
  type OrganizeDisplayRow,
} from "@/shared/hierarchy-organize/tree";
import type {
  OrganizeNode,
  OrganizeNodeRef,
} from "@/shared/hierarchy-organize/types";

export function useOrganizeSelection(
  nodes: OrganizeNode[],
  api?: GridApi<OrganizeDisplayRow>,
  controlledShowArchived?: boolean,
) {
  const [localShowArchived, setShowArchived] = useState(false);
  const showArchived = controlledShowArchived ?? localShowArchived;
  const { t } = useTranslation("organize");
  const [notice, setNotice] = useState<{ hidden: boolean; count: number }>();
  const [selected, setSelected] = useState<OrganizeNodeRef[]>([]);
  const rows = useMemo(
    () => organizeDisplayRows(nodes, showArchived),
    [nodes, showArchived],
  );
  useEffect(() => {
    const visible = new Set(rows.map((row) => row.id));
    const retained = selected.filter((item) => visible.has(item.id));
    if (retained.length !== selected.length) {
      setSelected(retained);
      setNotice({ hidden: false, count: selected.length - retained.length });
    }
  }, [rows, selected]);
  const roots = useMemo(
    () =>
      normalizeOrganizeSelection(
        nodes,
        selected.filter((item) => nodes.some((node) => node.id === item.id)),
      ),
    [nodes, selected],
  );
  const onSelectionChanged = useCallback(
    ({ api }: SelectionChangedEvent<OrganizeDisplayRow>) =>
      setSelected(api.getSelectedRows()),
    [],
  );
  const clearSelection = () => {
    api?.deselectAll();
    setSelected([]);
  };
  const changeArchivedVisibility = (value: boolean) => {
    if (!value) {
      const hidden = selected.filter(
        (item) => nodes.find((node) => node.id === item.id)?.isActive === false,
      );
      for (const item of hidden) api?.getRowNode(item.id)?.setSelected(false);
      setSelected(
        selected.filter((item) => !hidden.some((node) => node.id === item.id)),
      );
      setNotice(
        hidden.length ? { hidden: true, count: hidden.length } : undefined,
      );
    } else setNotice(undefined);
    setShowArchived(value);
  };
  return {
    rows,
    selected,
    roots,
    selectionNotice: !notice
      ? ""
      : notice.hidden
        ? t("deselectedHidden", { count: notice.count })
        : t("deselected", { count: notice.count }),
    showArchived,
    onSelectionChanged,
    clearSelection,
    changeArchivedVisibility,
  };
}
