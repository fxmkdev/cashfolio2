import { baseOverview } from "./-page-view.story-fixtures";

const hierarchy = [500, 400, 300, 200, 100, 50].map((amount, index) => ({
  id: index === 4 ? "group:other-group" : `account:other-${index}`,
  label: index === 4 ? "Smaller Group" : `Account ${index}`,
  kind: index === 4 ? ("group" as const) : ("account" as const),
  amount,
  children:
    index === 4
      ? [30, 25, 20, 15, 6, 4].map((childAmount, childIndex) => ({
          id: `account:child-${childIndex}`,
          label: `Child ${childIndex}`,
          kind: "account" as const,
          amount: childAmount,
          children: [],
        }))
      : [],
}));
function withAllocation(
  grouping: typeof baseOverview.accountBreakdownsByGrouping.accountStructure,
  nodes: typeof hierarchy,
) {
  const items = nodes.map(({ id, label, kind, amount }) => ({
    id,
    label,
    kind,
    amount,
    percentage: (amount / 1550) * 100,
  }));
  return {
    ...grouping,
    assetBreakdown: {
      ...grouping.assetBreakdown,
      hierarchy: nodes,
      totalAmount: 1550,
      items,
    },
    liabilityBreakdown: {
      ...grouping.liabilityBreakdown,
      hierarchy: nodes,
      totalAmount: 1550,
      items,
    },
  };
}

function otherOverview(nodes: typeof hierarchy) {
  const { accountStructure, assetClass } =
    baseOverview.accountBreakdownsByGrouping;
  return {
    ...baseOverview,
    accountBreakdownsByGrouping: {
      accountStructure: withAllocation(accountStructure, nodes),
      assetClass: withAllocation(assetClass, nodes),
    },
  };
}

const syntheticHierarchy = hierarchy.map((node) =>
  node.id === "account:other-5"
    ? {
        ...node,
        id: "account:virtual:transfer-clearing:account:currency:USD",
        label: "USD Transfer Clearing",
      }
    : node,
);

export const overview = otherOverview(hierarchy);
export const syntheticOverview = otherOverview(syntheticHierarchy);
