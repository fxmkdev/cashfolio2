import type { DisplayLanguage } from "@/i18n";
import { moveError } from "./move-error";
import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  BodyScrollEvent,
  DragItem,
  GridApi,
  IRowNode,
  IsRowValidDropPositionParams,
} from "ag-grid-enterprise";
import { planOrganizeMove } from "@/shared/hierarchy-organize/move";
import {
  normalizeOrganizeSelection,
  type OrganizeDisplayRow,
} from "@/shared/hierarchy-organize/tree";
import type {
  OrganizeMove,
  OrganizeNode,
  OrganizeNodeRef,
} from "@/shared/hierarchy-organize/types";
import { dragMoveSummary } from "./move-summary";
import { canContainChildren } from "@/shared/hierarchy-organize/types";

type DropParams = IsRowValidDropPositionParams<OrganizeDisplayRow>;
type DropPosition = "above" | "inside" | "below";

function dropPosition(
  row: OrganizeDisplayRow,
  { overNode, y }: DropParams,
): DropPosition {
  const ratio = (y - (overNode?.rowTop ?? 0)) / (overNode?.rowHeight || 38);
  if (canContainChildren(row) && ratio >= 0.25 && ratio <= 0.75)
    return "inside";
  return ratio < 0.5 ? "above" : "below";
}

function useDragExpansion(nodes: OrganizeNode[], blocked: boolean) {
  const collapsedTarget = useRef<IRowNode<OrganizeDisplayRow> | undefined>(
    undefined,
  );
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clearHover = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  useEffect(
    () => () => {
      clearHover();
      collapsedTarget.current = undefined;
    },
    [blocked, nodes, clearHover],
  );

  const trackTarget = useCallback(
    ({ overNode, draggingEvent }: DropParams) => {
      // Autoscroll can open the previous target before validation, bypassing
      // rowDragInsertDelay. Restore it before paint if our timer hasn't fired.
      const previous = collapsedTarget.current;
      if (draggingEvent?.fromNudge && previous?.expanded) {
        previous.setExpanded(false, undefined, true);
      }
      // In blank space AG Grid can still open the last hovered group, even
      // when it reports an ancestor as the drop target. Keep the guard here.
      // validateDrop rejects the drop and cancels the timer via leave().
      if (!overNode) return;
      const next = overNode.group && !overNode.expanded ? overNode : undefined;
      if (previous !== next) clearHover();
      collapsedTarget.current = next;
    },
    [clearHover],
  );

  const scheduleExpansion = useCallback(() => {
    const target = collapsedTarget.current;
    if (!target || timer.current !== undefined) return;
    timer.current = setTimeout(() => {
      timer.current = undefined;
      collapsedTarget.current = undefined;
      target.setExpanded(true);
    }, 800);
  }, []);
  const onBodyScroll = useCallback(
    ({ direction }: BodyScrollEvent) => {
      if (direction === "vertical") clearHover();
    },
    [clearHover],
  );
  return { trackTarget, scheduleExpansion, clearHover, onBodyScroll };
}

export function dragMove(
  items: OrganizeNodeRef[],
  target: OrganizeDisplayRow,
  position: DropPosition,
): OrganizeMove {
  if (position === "inside") {
    if (!canContainChildren(target))
      throw new Error("Accounts cannot contain other items.");
    return { items, parentId: target.id, placement: "last" };
  }
  return {
    items,
    parentId: target.parentId ?? null,
    placement: position === "above" ? "before" : "after",
    anchorId: target.id,
  };
}

export function useOrganizeDrag({
  labels,
  enabledLanguages,
  nodes,
  api,
  blocked,
  saveMove,
  isCategory,
}: {
  labels?: ReadonlyMap<string, string>;
  enabledLanguages?: DisplayLanguage[];
  nodes: OrganizeNode[];
  api?: GridApi<OrganizeDisplayRow>;
  blocked: boolean;
  saveMove: (move: OrganizeMove) => Promise<boolean | undefined>;
  isCategory?: boolean;
}) {
  const { t, i18n } = useTranslation("common");
  const language = i18n.language;
  const { t: translateError } = useTranslation("mutation");
  const proposed = useRef<OrganizeMove | undefined>(undefined);
  const session = useRef<{ item?: DragItem; cancelled: boolean }>({
    cancelled: false,
  });
  const [dragging, setDragging] = useState(false);
  const [hint, setHint] = useState("");
  const hintRef = useRef("");
  const previewCache = useRef<
    { nodes: OrganizeNode[]; key: string; message: string } | undefined
  >(undefined);
  const { trackTarget, scheduleExpansion, clearHover, onBodyScroll } =
    useDragExpansion(nodes, blocked);
  const showHint = useCallback((value: string) => {
    hintRef.current = value;
    setHint(value);
  }, []);
  const itemsFor = useCallback(
    (source: IRowNode<OrganizeDisplayRow>): OrganizeNodeRef[] => {
      const selected = source.isSelected()
        ? (api?.getSelectedRows() ?? [])
        : source.data
          ? [source.data]
          : [];
      return normalizeOrganizeSelection(nodes, selected);
    },
    [api, nodes],
  );
  const preview = useCallback(
    (move: OrganizeMove) => {
      const key = JSON.stringify([language, enabledLanguages, move]);
      if (
        previewCache.current?.nodes === nodes &&
        previewCache.current.key === key
      ) {
        proposed.current = move;
        showHint(previewCache.current.message);
        return;
      }
      const next = planOrganizeMove(nodes, move, enabledLanguages);
      proposed.current = move;
      const message = dragMoveSummary(nodes, next, move, t, labels);
      previewCache.current = { nodes, key, message };
      showHint(message);
    },
    [nodes, showHint, language, t, labels, enabledLanguages],
  );
  const leave = useCallback(() => {
    proposed.current = undefined;
    clearHover();
    api?.setRowDropPositionIndicator(null);
    showHint("");
  }, [api, clearHover, showHint]);
  const cancel = useCallback(() => {
    setDragging(false);
    session.current.cancelled = true;
    leave();
  }, [leave]);
  const finish = useCallback(() => {
    setDragging(false);
    const move = proposed.current;
    leave();
    if (move && !session.current.cancelled && !blocked) void saveMove(move);
  }, [blocked, leave, saveMove]);
  const validateDrop = useCallback(
    (params: DropParams) => {
      // AG Grid validates before rowDragEnter. Each drag has a fresh item,
      // including a second drag of the same row immediately after Escape.
      const item = params.draggingEvent?.dragItem;
      if (session.current.item !== item) {
        session.current = { item, cancelled: false };
      }
      trackTarget(params);
      if (blocked || session.current.cancelled) {
        leave();
        return false;
      }
      setDragging(true);
      const target = params.overNode;
      const row = target?.data;
      if (!row) {
        leave();
        return false;
      }
      const position = dropPosition(row, params);
      try {
        preview(dragMove(itemsFor(params.source), row, position));
        if (position === "inside") scheduleExpansion();
        else clearHover();
        // AG Grid can turn an inside drop on the current parent into an
        // edge indicator. Show the position that the move planner will use.
        api?.setRowDropPositionIndicator({
          row: target,
          dropIndicatorPosition: position,
        });
        return {
          allowed: true,
          highlight: false,
          target,
          position,
          newParent: position === "inside" ? target : target.parent,
          changed: true,
        };
      } catch (error) {
        leave();
        showHint(moveError(error, translateError, isCategory));
        return false;
      }
    },
    [
      api,
      blocked,
      clearHover,
      itemsFor,
      leave,
      preview,
      scheduleExpansion,
      showHint,
      trackTarget,
      translateError,
      isCategory,
    ],
  );
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") cancelRef.current();
    };
    document.addEventListener("keydown", escape);
    const released = () => {
      clearHover();
      setDragging(false);
    };
    document.addEventListener("pointerup", released);
    document.addEventListener("mouseup", released);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("pointerup", released);
      document.removeEventListener("mouseup", released);
    };
  }, [clearHover]);
  const dragText = useCallback(
    () => hintRef.current || t("organize:moveSelected"),
    [t],
  );
  return {
    dragging,
    hint,
    cancel,
    leave,
    finish,
    onBodyScroll,
    validateDrop,
    dragText,
  };
}
