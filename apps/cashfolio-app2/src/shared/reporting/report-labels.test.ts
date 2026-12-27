import { describe, it, expect } from "vitest";
import { createAppI18n } from "@/i18n";
import { defaultAssetClassNodes } from "../classification/asset-class";
import {
  assetClassRowId,
  UNCLASSIFIED_ROW_ID,
  unitRowId,
} from "../accounts/account-return-groups";
import { reportLabels } from "./report-labels";
import type { HistoryScopeOption } from "./history-scope";
import {
  performanceCodes,
  performanceMessage,
  isPerformanceCode,
} from "./performance-diagnostic";

const en = createAppI18n("en").getFixedT(null, "reports");
const de = createAppI18n("de").getFixedT(null, "reports");
const equity = defaultAssetClassNodes.find((n) => n.id === "EQUITIES")!;
const sibling = {
  ...equity,
  id: "custom",
  name: "Aktien",
  usesDefaultName: false,
};
const scopes: HistoryScopeOption[] = [
  {
    value: "gain-loss-account:a",
    label: "Equities / Portfolio",
    treeLabel: "Portfolio",
    kind: "gainLoss",
    parentValue: "asset-class:EQUITIES",
  },
  {
    value: "asset-class:EQUITIES",
    label: "Equities",
    treeLabel: "Equities",
    kind: "gainLoss",
  },
];
describe("viewer-specific report labels", () => {
  it("qualifies a hidden sibling before filtering, with identical IDs, totals and book content on warm and cold reads", () => {
    const tree = [
      {
        id: "asset-class:EQUITIES",
        label: "Equities",
        amount: 12,
        children: [
          { id: "account:a", label: "Equities", amount: 12, children: [] },
        ],
      },
    ];
    const cold = structuredClone(tree);
    for (const t of [en, de, en]) {
      const labels = reportLabels([equity, sibling], t);
      const expected = t === en ? "Equities" : "Aktien (Equities)";
      expect(labels.tree(tree)).toEqual([{ ...cold[0], label: expected }]);
      expect(labels.tree(structuredClone(cold))).toEqual(labels.tree(tree));
      expect(labels.history(scopes)[0]).toEqual({
        ...scopes[0],
        label: expected + " / Portfolio",
      });
      expect(labels.returnGroup(assetClassRowId("EQUITIES"), "Equities")).toBe(
        expected,
      );
    }
    expect(tree).toEqual(cold);
    expect(scopes[0].label).toBe("Equities / Portfolio");
  });
  it.each([
    [
      "missing-counterpart",
      "Unattributed (No Counterpart Account)",
      "Nicht zugeordnet (kein Gegenkonto)",
    ],
    [
      "multiple-counterparts",
      "Unattributed (Multiple Counterpart Accounts)",
      "Nicht zugeordnet (mehrere Gegenkonten)",
    ],
  ])(
    "translates %s by ID in report rows and History paths",
    (reason, english, german) => {
      for (const prefix of ["account", "gain-loss-account"] as const) {
        const id = `${prefix}:explicit-unattributed:${reason}` as const;
        const parentValue = "group:virtual:gain-loss-unattributed";
        const rows = [
          { id, label: english, children: [] },
          { id: prefix + ":real", label: english, children: [] },
        ];
        const options: HistoryScopeOption[] = [
          { value: parentValue, kind: "group", label: "Unattributed" },
          {
            value: id,
            kind: "gainLoss",
            treeLabel: english,
            label: "Unattributed / " + english,
            parentValue,
          },
        ];
        const labels = reportLabels([], de);
        expect(labels.tree(rows)).toEqual([
          { ...rows[0], label: german },
          rows[1],
        ]);
        expect(labels.history(options)[1]).toEqual({
          ...options[1],
          treeLabel: german,
          label: "Nicht zugeordnet / " + german,
        });
        expect(reportLabels([], en).history(options)).toEqual(options);
      }
    },
  );
  it("uses the current class metadata for an old selection without changing custom names", () => {
    const renamed = { ...equity, name: "My Shares", usesDefaultName: false };
    for (const t of [en, de])
      expect(reportLabels([renamed], t).history(scopes)[0].label).toBe(
        "My Shares / Portfolio",
      );
    expect(reportLabels([equity], de).history(scopes)[0]).toMatchObject({
      value: "gain-loss-account:a",
      treeLabel: "Portfolio",
      label: "Aktien / Portfolio",
    });
  });
  it("shows the full current path in attribution explanations", () => {
    for (const [t, path] of [
      [en, "Cash & Cash Equivalents / Bank Deposits"],
      [de, "Zahlungsmittel und Zahlungsmitteläquivalente / Bankguthaben"],
    ] as const) {
      expect(
        reportLabels(defaultAssetClassNodes, t).classPath("BANK_DEPOSITS"),
      ).toBe(path);
    }
    const renamed = defaultAssetClassNodes.map((node) =>
      node.id === "CASH_AND_CASH_EQUIVALENTS"
        ? { ...node, name: "My Cash", usesDefaultName: false }
        : node,
    );
    expect(reportLabels(renamed, de).classPath("BANK_DEPOSITS")).toBe(
      "My Cash / Bankguthaben",
    );
    expect(reportLabels(renamed, de).classPath(null)).toBe(
      "Nicht klassifiziert",
    );
  });
  it("labels virtual groups by ID even when their names match custom content", () => {
    const labels = reportLabels([equity], de);
    expect(
      labels
        .tree([
          { id: "asset-class:missing", label: "My Shares", children: [] },
          {
            id: "asset-class:unclassified",
            label: "Unclassified",
            children: [],
          },
        ])
        .map((row) => row.label),
    ).toEqual(["My Shares", "Nicht klassifiziert"]);
    expect(labels.returnGroup("__archived__:root", "Archived")).toBe(
      "Archiviert",
    );
    expect(labels.returnGroup("custom", "Archived")).toBe("Archived");
    expect(
      labels.returnGroup(
        unitRowId("a", "managed-portfolios"),
        "Total Value Accounts",
      ),
    ).toBe("Konten mit Gesamtwert");
    expect(labels.returnGroup(UNCLASSIFIED_ROW_ID, "Unclassified")).toBe(
      "Nicht klassifiziert",
    );
    expect(
      labels.history([
        {
          value: "group:a",
          kind: "group",
          label: "A",
          treeLabel: "A",
          parentValue: "group:a",
        },
      ])[0].label,
    ).toBe("A");
  });
  it.each(performanceCodes)("translates %s in both languages", (code) => {
    const english = performanceMessage(code, en);
    const german = performanceMessage(code, de);
    expect(english).toBe(en("reports:" + code));
    expect(german).toBe(de("reports:" + code));
    expect(german).not.toBe(english);
  });
  it("keeps diagnostics independent of the viewer and rejects unknown codes", () => {
    expect(isPerformanceCode("negative")).toBe(true);
    expect(isPerformanceCode("server stack trace")).toBe(false);
    expect(performanceMessage("negative", en)).toContain("negative");
    expect(performanceMessage("negative", de)).toContain("negativ");
  });
});
