import { expect, it } from "vitest";
import {
  bulkDisabledReason,
  bulkStatusAction,
  bulkLifecycleAvailability,
} from "./lifecycle";
import { createAppI18n } from "@/i18n";
import { BulkLifecycleConflict } from "@/shared/hierarchy-organize/lifecycle";
import { createOrganizerStoryApi } from "./story-fixtures";
import type { OrganizeNodeRef } from "@/shared/hierarchy-organize/types";

it.each([
  { ids: ["checking"], archived: true, expected: "unarchive" },
  { ids: ["empty"], archived: true, expected: "unarchive" },
  { ids: ["checking", "empty"], archived: true, expected: "unarchive" },
  { ids: ["checking", "empty"], archived: false, expected: "archive" },
  { ids: ["checking", "archived"], archived: false, expected: "archive" },
  { ids: [], archived: true, expected: "archive" },
])(
  "chooses $expected for $ids with archived=$archived",
  async ({ ids, archived, expected }) => {
    const api = createOrganizerStoryApi();
    const snapshot = await api.load();
    if (archived) for (const node of snapshot.nodes) node.isActive = false;
    const selected = snapshot.nodes.filter((node) => ids.includes(node.id));
    expect(bulkStatusAction(snapshot, selected)).toBe(expected);
  },
);

it("shows Unarchive independently of an archived ancestor's eligibility restrictions", async () => {
  const snapshot = await createOrganizerStoryApi().load();
  const selected: OrganizeNodeRef[] = [
    { id: "nested", nodeType: "accountGroup" },
    { id: "holding", nodeType: "account" },
  ];
  for (const node of snapshot.nodes) node.isActive = false;
  snapshot.actionAvailability.holding.unarchivable = false;
  snapshot.actionAvailability.holding.unarchiveDisabledReason =
    "Its parent group is archived";
  snapshot.actionAvailability.nested.unarchivable = true;
  expect(bulkStatusAction(snapshot, selected)).toBe("unarchive");
  const { enabled, error } = bulkLifecycleAvailability(
    snapshot,
    selected,
    "unarchive",
  );
  expect(enabled).toBe(false);
  const t = createAppI18n("de").getFixedT(null, "mutation");
  expect(bulkDisabledReason(error, t)).toMatch(
    /^Brokerage: .*archiviert.*\(Investments\)$/,
  );
  expect(bulkDisabledReason(new Error("diagnostic"), t)).toBe(
    t("organize:itemMissing"),
  );
  expect(bulkDisabledReason(undefined, t)).toBeUndefined();
});

it("preserves user names when translating disabled bulk actions", async () => {
  const snapshot = await createOrganizerStoryApi().load();
  const account = snapshot.nodes.find((node) => node.id === "checking")!;
  account.name = "Mine: (privat)";
  snapshot.actionAvailability.checking.deletable = false;
  snapshot.actionAvailability.checking.deleteDisabledReason =
    "Cannot delete account because it has bookings";
  const { error } = bulkLifecycleAvailability(snapshot, [account], "delete");
  const t = createAppI18n("de").getFixedT(null, "mutation");
  expect(bulkDisabledReason(error, t)).toBe(
    `Mine: (privat): ${t("hasBookings")}`,
  );
});

it.each([
  [
    "archive",
    "Group is already archived",
    "Dieser Eintrag ist bereits archiviert.",
  ],
  [
    "unarchive",
    "Account is already active",
    "Dieser Eintrag ist bereits aktiv.",
  ],
] as const)("explains a mixed selection for %s", (action, reason, expected) => {
  const t = createAppI18n("de").getFixedT(null, "mutation");
  expect(
    bulkDisabledReason(new BulkLifecycleConflict("Sparen", reason), t),
  ).toBe(`Sparen: ${expected}`);
});

it("does not infer archived status from missing or mismatched rows", async () => {
  const snapshot = await createOrganizerStoryApi().load();
  const archived = { id: "archived", nodeType: "account" as const };
  for (const selected of [
    [archived, { id: "missing", nodeType: "account" as const }],
    [{ ...archived, nodeType: "accountGroup" as const }],
  ])
    expect(bulkStatusAction(snapshot, selected)).toBe("archive");
});
