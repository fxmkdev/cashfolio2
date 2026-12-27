import { describe, expect, it } from "vitest";
import { createAppI18n } from "@/i18n";
import { organizerMessage, type OrganizerMessage } from "./organizer-message";
import { dragMoveSummary } from "./move-summary";
import { organizeStoryNodes } from "./story-fixtures";

describe("hierarchy feedback", () => {
  const de = createAppI18n("de");
  const t = de.getFixedT(null, "organize");
  it("translates a committed action at display time and preserves the name", () => {
    const message = { action: "archive", name: "My Shares" } as const;
    expect(
      organizerMessage(
        message,
        createAppI18n("en").getFixedT(null, "organize"),
      ),
    ).toBe("My Shares archived.");
    expect(organizerMessage(message, t)).toBe("My Shares wurde archiviert.");
  });
  it.each<[OrganizerMessage | undefined, string]>([
    [undefined, ""],
    ["unchanged", "bereits an dieser Position"],
    ["moved", "Verschiebung gespeichert."],
    ["saved", "Änderungen gespeichert."],
    [
      { action: "unarchive", name: "Old Fund" },
      "Old Fund wurde aus dem Archiv geholt.",
    ],
    [{ action: "delete", name: "Old Fund" }, "Old Fund wurde gelöscht."],
    [{ action: "delete", count: 1 }, "1 ausgewählter Eintrag wurde gelöscht."],
    [
      { action: "archive", count: 3 },
      "3 ausgewählte Einträge wurden archiviert.",
    ],
    [
      { action: "unarchive", count: 2 },
      "2 ausgewählte Einträge wurden aus dem Archiv geholt.",
    ],
  ])("translates %j", (message, expected) => {
    expect(organizerMessage(message, t)).toContain(expected);
  });
  it("uses the pre-deletion sibling set in the active language", () => {
    const item = {
      id: "EQUITIES",
      name: "Equities",
      parentId: null,
      usesDefaultName: true,
      sortOrder: 0,
    };
    const classes = [
      item,
      { ...item, id: "custom", name: "Aktien", usesDefaultName: false },
    ];
    expect(
      organizerMessage({ action: "delete", id: item.id, classes }, t),
    ).toBe("Aktien (Equities) wurde gelöscht.");
  });
  it("keeps the anchor and destination intact in drag feedback", () => {
    const hint = dragMoveSummary(
      organizeStoryNodes,
      organizeStoryNodes,
      {
        items: [{ nodeType: "account", id: "checking" }],
        parentId: "investments",
        placement: "after",
        anchorId: "archived",
      },
      de.getFixedT(null, "common"),
    );
    expect(hint).toContain(
      "1 Eintrag nach Old Fund in Investments verschieben",
    );
    expect(hint).toContain("0 untergeordnete Einträge");
  });
});
