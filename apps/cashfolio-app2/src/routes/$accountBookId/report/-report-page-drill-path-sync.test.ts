import { describe, expect, test } from "vitest";
import type { BreakdownHierarchyNode } from "@/shared/reporting/breakdown-hierarchy";
import type { GainsLossesBreakdownNode } from "./-gains-losses/-gains-losses-breakdown-types";
import { getSyncedReportDrillPaths } from "./-report-page-drill-path-sync";

function breakdownNode(args: {
  id: string;
  children?: BreakdownHierarchyNode[];
}): BreakdownHierarchyNode {
  return {
    id: args.id,
    label: args.id,
    kind: "group",
    amount: 1,
    children: args.children ?? [],
  };
}

function gainsLossesNode(args: {
  id: string;
  children?: GainsLossesBreakdownNode[];
}): GainsLossesBreakdownNode {
  return {
    id: args.id,
    label: args.id,
    realizedGainLoss: 1,
    unrealizedGainLoss: 0,
    totalGainLoss: 1,
    children: args.children ?? [],
  };
}

const validBreakdownHierarchy = [
  breakdownNode({
    id: "group:root",
    children: [
      breakdownNode({
        id: "group:child",
        children: [breakdownNode({ id: "group:leaf" })],
      }),
    ],
  }),
];
const validGainsLossesHierarchy = [
  gainsLossesNode({
    id: "unit-type:fx",
    children: [gainsLossesNode({ id: "unit:fx:USD" })],
  }),
];

function getBaseSyncInput() {
  return {
    drillPathByBreakdown: {
      expense: ["group:root"],
      income: ["group:root"],
      cashFlow: ["group:root"],
    },
    drillPathByAllocationBreakdown: {
      asset: ["group:root"],
      liability: ["group:root"],
    },
    drillPathByGainsLosses: ["unit-type:fx"],
    expenseBreakdownHierarchy: validBreakdownHierarchy,
    incomeBreakdownHierarchy: validBreakdownHierarchy,
    cashFlowBreakdownHierarchy: validBreakdownHierarchy,
    assetBreakdownHierarchy: validBreakdownHierarchy,
    liabilityBreakdownHierarchy: validBreakdownHierarchy,
    gainsLossesBreakdownHierarchy: validGainsLossesHierarchy,
  };
}

describe("getSyncedReportDrillPaths", () => {
  test("preserves comparison-only paths while Cash Flow is active and still clamps Cash Flow", () => {
    const input = {
      ...getBaseSyncInput(),
      expenseBreakdownHierarchy: [],
      incomeBreakdownHierarchy: [],
      cashFlowBreakdownHierarchy: [],
    };
    const pending = getSyncedReportDrillPaths({
      ...input,
      pendingComparison: true,
    });
    expect(pending.hasBreakdownChanges).toBe(true);
    expect(pending.drillPathByBreakdown).toEqual({
      expense: ["group:root"],
      income: ["group:root"],
      cashFlow: [],
    });
    const resolved = getSyncedReportDrillPaths({
      ...input,
      drillPathByBreakdown: pending.drillPathByBreakdown,
      incomeBreakdownHierarchy: validBreakdownHierarchy,
      pendingComparison: false,
    });
    expect(resolved.drillPathByBreakdown).toEqual({
      expense: [],
      income: ["group:root"],
      cashFlow: [],
    });
  });

  test("persists the surviving class after a period change and is stable on the next sync", () => {
    const input = {
      ...getBaseSyncInput(),
      drillPathByGainsLosses: [
        "asset-class:EQUITIES",
        "gain-loss-investment:EQUITIES:SECURITY:AAPL",
      ],
      gainsLossesBreakdownHierarchy: [
        gainsLossesNode({
          id: "asset-class:EQUITIES",
          children: [
            gainsLossesNode({
              id: "gain-loss-investment:EQUITIES:SECURITY:MSFT",
              children: [gainsLossesNode({ id: "gain-loss-account:MSFT" })],
            }),
          ],
        }),
      ],
    };
    const synced = getSyncedReportDrillPaths(input);
    expect(synced.drillPathByGainsLosses).toEqual(["asset-class:EQUITIES"]);
    expect(synced.hasGainsLossesChanges).toBe(true);
    expect(synced.hasBreakdownChanges).toBe(false);
    expect(synced.hasAllocationBreakdownChanges).toBe(false);
    const repeated = getSyncedReportDrillPaths({
      ...input,
      drillPathByGainsLosses: synced.drillPathByGainsLosses,
    });
    expect(repeated.drillPathByGainsLosses).toEqual(["asset-class:EQUITIES"]);
    expect(repeated.hasGainsLossesChanges).toBe(false);
  });
  test("reports no changes when every stored path is still valid", () => {
    const synced = getSyncedReportDrillPaths(getBaseSyncInput());

    expect(synced).toMatchObject({
      drillPathByBreakdown: {
        expense: ["group:root"],
        income: ["group:root"],
        cashFlow: ["group:root"],
      },
      drillPathByAllocationBreakdown: {
        asset: ["group:root"],
        liability: ["group:root"],
      },
      drillPathByGainsLosses: ["unit-type:fx"],
      hasBreakdownChanges: false,
      hasAllocationBreakdownChanges: false,
      hasGainsLossesChanges: false,
    });
  });

  test("clamps flow breakdown paths independently", () => {
    const synced = getSyncedReportDrillPaths({
      ...getBaseSyncInput(),
      drillPathByBreakdown: {
        expense: ["group:root", "group:missing"],
        income: ["group:root", "group:child"],
        cashFlow: ["group:root", "group:child", "group:missing"],
      },
    });

    expect(synced.drillPathByBreakdown).toEqual({
      expense: ["group:root"],
      income: ["group:root", "group:child"],
      cashFlow: ["group:root", "group:child"],
    });
    expect(synced.hasBreakdownChanges).toBe(true);
    expect(synced.hasAllocationBreakdownChanges).toBe(false);
    expect(synced.hasGainsLossesChanges).toBe(false);
  });

  test("clamps asset and liability paths independently", () => {
    const synced = getSyncedReportDrillPaths({
      ...getBaseSyncInput(),
      drillPathByAllocationBreakdown: {
        asset: ["group:root", "group:child"],
        liability: ["group:root", "group:missing"],
      },
    });

    expect(synced.drillPathByAllocationBreakdown).toEqual({
      asset: ["group:root", "group:child"],
      liability: ["group:root"],
    });
    expect(synced.hasBreakdownChanges).toBe(false);
    expect(synced.hasAllocationBreakdownChanges).toBe(true);
    expect(synced.hasGainsLossesChanges).toBe(false);
  });

  test("clamps gains/losses paths independently", () => {
    const synced = getSyncedReportDrillPaths({
      ...getBaseSyncInput(),
      drillPathByGainsLosses: ["unit-type:fx", "unit:missing"],
    });

    expect(synced.drillPathByGainsLosses).toEqual(["unit-type:fx"]);
    expect(synced.hasBreakdownChanges).toBe(false);
    expect(synced.hasAllocationBreakdownChanges).toBe(false);
    expect(synced.hasGainsLossesChanges).toBe(true);
  });

  test("returns empty clamped paths for empty hierarchies", () => {
    const synced = getSyncedReportDrillPaths({
      ...getBaseSyncInput(),
      expenseBreakdownHierarchy: [],
      incomeBreakdownHierarchy: [],
      cashFlowBreakdownHierarchy: [],
      assetBreakdownHierarchy: [],
      liabilityBreakdownHierarchy: [],
      gainsLossesBreakdownHierarchy: [],
    });

    expect(synced.drillPathByBreakdown).toEqual({
      expense: [],
      income: [],
      cashFlow: [],
    });
    expect(synced.drillPathByAllocationBreakdown).toEqual({
      asset: [],
      liability: [],
    });
    expect(synced.drillPathByGainsLosses).toEqual([]);
  });
});
