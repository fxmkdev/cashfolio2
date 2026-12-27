import {
  SELECTION_COLUMN_ID,
  type SuppressKeyboardEventParams,
  type SuppressMouseEventHandlingParams,
} from "ag-grid-enterprise";

// A plain second click keeps the details open. Let the grid handle intentional
// deselection with Ctrl/Cmd+click or Space, and keep mousedown focus handling.
export const keepSelectedRowOnClick = {
  cellRendererParams: {
    suppressMouseEventHandling: ({
      event,
      node,
    }: SuppressMouseEventHandlingParams) =>
      event.type === "click" &&
      !event.ctrlKey &&
      !event.metaKey &&
      node.isSelected() === true,
  },
};

// Grid 37 ties Space on ordinary cells to mouse selection. Cashfolio keeps
// clicks available for details and editing, independently of keyboard selection.
export function handleRowSelectionSpace({
  api,
  column,
  editing,
  event,
  node,
}: SuppressKeyboardEventParams) {
  if (
    event.key !== " " ||
    editing ||
    event.altKey ||
    event.isComposing ||
    !node.selectable ||
    node.rowPinned ||
    column.getColId() === SELECTION_COLUMN_ID ||
    !(event.target instanceof HTMLElement && event.target.matches(".ag-cell"))
  )
    return false;

  const selection = api.getGridOption("rowSelection");
  if (
    typeof selection !== "object" ||
    selection.mode !== "multiRow" ||
    selection.enableClickSelection
  )
    return false;

  // Use the same range anchor, filtered groups and inclusion rules as the
  // checkbox. Dispatching the click leaves focus on the original cell.
  const checkbox = event.target
    .closest(".ag-row")
    ?.querySelector(".ag-selection-checkbox input:enabled");
  if (!checkbox) return false;
  event.preventDefault();
  if (!event.repeat)
    checkbox.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        shiftKey: event.shiftKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
      }),
    );
  return true;
}
