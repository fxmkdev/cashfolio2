import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IsRowValidDropPositionParams } from "ag-grid-enterprise";
import {
  organizeDisplayRows,
  type OrganizeDisplayRow,
} from "@/shared/hierarchy-organize/tree";
import { renderHook } from "./organizer-test-hook-harness";
import { setupOrganizerTests } from "./organizer-test-support";
import { organizeStoryNodes } from "./story-fixtures";
import { useOrganizeDrag } from "./use-organize-drag";

vi.mock("react-i18next", async () => {
  const { createAppI18n } = await import("@/i18n");
  const i18n = createAppI18n("de");
  return {
    useTranslation: (namespace: string) => ({
      i18n,
      t: i18n.getFixedT(null, namespace),
    }),
  };
});

vi.mock(
  "react",
  async () => (await import("./organizer-test-hook-harness")).reactHooksMock,
);

beforeEach(() => {
  vi.stubGlobal("document", new EventTarget());
});
afterEach(() => {
  vi.unstubAllGlobals();
});
setupOrganizerTests();

function setup() {
  const saveMove = vi.fn().mockResolvedValue(true);
  const drag = renderHook(() =>
    useOrganizeDrag({ nodes: organizeStoryNodes, blocked: false, saveMove }),
  );
  const rows = organizeDisplayRows(organizeStoryNodes);
  function group(id: string) {
    return {
      data: rows.find((row) => row.id === id)!,
      group: true,
      expanded: false,
      rowTop: 100,
      rowHeight: 40,
      setExpanded: vi.fn(),
    };
  }
  const brokerage = group("nested");
  const investments = group("investments");
  const dragItem = {};
  const hover = (offset = 20, overNode = brokerage, sourceId = "checking") =>
    drag.validateDrop({
      draggingEvent: { dragItem },
      source: {
        data: rows.find((row) => row.id === sourceId),
        isSelected: () => false,
      },
      overNode,
      y: overNode.rowTop + offset,
    } as unknown as IsRowValidDropPositionParams<OrganizeDisplayRow>);
  const belowRows = (fromNudge = false) =>
    drag.validateDrop({
      draggingEvent: { dragItem, fromNudge },
      overNode: undefined,
      target: investments,
      y: 300,
    } as unknown as IsRowValidDropPositionParams<OrganizeDisplayRow>);
  return { drag, hover, belowRows, brokerage, investments, saveMove };
}

describe("organizer hover expansion", () => {
  it("counts continuous time in the center and restarts after either edge", () => {
    const { hover, brokerage } = setup();
    for (const edge of [3, 37]) {
      hover();
      vi.advanceTimersByTime(600);
      hover(edge);
      vi.advanceTimersByTime(1000);
      expect(brokerage.setExpanded).not.toHaveBeenCalled();
    }
    hover(12);
    vi.advanceTimersByTime(500);
    hover(28);
    vi.advanceTimersByTime(299);
    expect(brokerage.setExpanded).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(brokerage.setExpanded).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("starts a fresh delay over another group", () => {
    const { hover, brokerage, investments } = setup();
    hover();
    vi.advanceTimersByTime(600);
    hover(20, investments);
    vi.advanceTimersByTime(600);
    expect(brokerage.setExpanded).not.toHaveBeenCalled();
    expect(investments.setExpanded).not.toHaveBeenCalled();
    vi.advanceTimersByTime(200);
    expect(investments.setExpanded).toHaveBeenCalledExactlyOnceWith(true);
  });

  it("never opens a group for an invalid drop into a descendant", () => {
    const { hover, brokerage, drag } = setup();
    expect(hover(20, brokerage, "investments")).toBe(false);
    expect(drag.dragText()).toContain("untergeordneten Einträge");
    vi.advanceTimersByTime(1000);
    expect(brokerage.setExpanded).not.toHaveBeenCalled();
  });

  it("restores the fallback group without accepting a drop below the rows", () => {
    const { drag, hover, belowRows, brokerage, saveMove } = setup();
    hover();
    vi.advanceTimersByTime(300);
    expect(belowRows()).toBe(false);
    brokerage.expanded = true;
    expect(belowRows(true)).toBe(false);
    vi.advanceTimersByTime(900);
    expect(brokerage.setExpanded).toHaveBeenCalledExactlyOnceWith(
      false,
      undefined,
      true,
    );
    drag.finish();
    expect(saveMove).not.toHaveBeenCalled();
  });

  it("ignores further movement and release from a cancelled drag", () => {
    const { drag, hover, brokerage, saveMove } = setup();
    hover();
    drag.cancel();
    expect(hover()).toBe(false);
    vi.advanceTimersByTime(800);
    drag.finish();
    expect(brokerage.setExpanded).not.toHaveBeenCalled();
    expect(saveMove).not.toHaveBeenCalled();
  });

  it.each(["leave", "cancel", "finish"] as const)(
    "clears pending expansion on %s and saves only a completed drop",
    (action) => {
      const { drag, hover, brokerage, saveMove } = setup();
      hover();
      drag[action]();
      expect(saveMove).toHaveBeenCalledTimes(action === "finish" ? 1 : 0);
      vi.advanceTimersByTime(1000);
      expect(brokerage.setExpanded).not.toHaveBeenCalled();
    },
  );
});
