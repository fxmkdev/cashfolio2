import type { FundNode, FundSummary } from "@/shared/reporting/flow-of-funds";

function node(id: string, label: string, values: Partial<FundNode>): FundNode {
  return {
    id,
    label,
    children: [],
    opening: 0,
    closing: 0,
    valuation: 0,
    movement: 0,
    change: 0,
    inflows: 0,
    outflows: 0,
    ...values,
  };
}
export function exampleFunds(cash: boolean): FundSummary {
  const outflows = cash ? 5900 : 5500;
  const opening = cash ? 11000 : 240800;
  const movement = 8000 - outflows;
  const valuation = cash ? 40 : 1700;
  const change = movement + valuation;
  const account = node("bank", "Bank", {
    opening,
    closing: opening + change,
    movement,
    change,
    valuation,
    target: { kind: "ledger", accountId: "bank" },
  });
  const allocation = [
    node("banking", "Banking", {
      ...account,
      id: "banking",
      label: "Banking",
      target: undefined,
      children: [account],
    }),
  ];
  const source = (label: string, value: number) =>
    node(label, label, {
      inflows: Math.max(value, 0),
      outflows: Math.max(-value, 0),
      movement: value,
      change: value,
      target: { kind: "source", accountId: label },
    });
  const categories = [
    node("income", "Income", {
      inflows: 8000,
      movement: 8000,
      change: 8000,
      children: [source("Salary", 7500), source("Interest", 500)],
    }),
    node("housing", "Housing", {
      outflows: 1900,
      movement: -1900,
      change: -1900,
      children: [
        source("Rent", -1500),
        node("utilities", "Utilities", {
          outflows: 300,
          movement: -300,
          change: -300,
          children: [
            source("Electricity", -140),
            source("Water", -60),
            source("Heating", -100),
          ],
        }),
        source("Insurance", -100),
      ],
    }),
    source("Food", -1300),
    source("Transport", -900),
    source("Other", -1400),
  ];
  const investment = source("Investments", -400);
  const gains = node("valuation", "Gains/Losses", {
    valuation,
    change: valuation,
    children: [
      node("bank", "Bank", {
        valuation,
        change: valuation,
        target: { kind: "valuation", accountId: "bank" },
      }),
    ],
  });
  return {
    opening,
    closing: opening + change,
    afterFlow: opening + movement,
    valuation,
    movement,
    change,
    inflows: 8000,
    outflows,
    partial: false,
    estimated: false,
    difference: 0,
    allocationDifference: 0,
    sourceDifference: 0,
    allocation: {
      accountStructure: allocation,
      assetClass: [{ ...allocation[0]!, label: "Cash & Cash Equivalents" }],
    },
    sources: {
      accountStructure: [...categories, ...(cash ? [investment] : []), gains],
      assetClass: [
        ...categories,
        ...(cash
          ? [
              node("equities", "Equities", {
                movement: -400,
                outflows: 400,
                change: -400,
                children: [investment],
              }),
            ]
          : []),
        {
          ...gains,
          children: [
            node("cash", "Cash & Cash Equivalents", {
              valuation,
              change: valuation,
              children: gains.children,
            }),
          ],
        },
      ],
    },
  };
}

export function mixedValuations(
  gain: number,
  loss: number,
  transactions = true,
): FundSummary {
  const base = exampleFunds(false);
  const { opening } = base;
  const movement = transactions ? base.movement : 0;
  const valuation = gain - loss;
  const change = movement + valuation;
  const investments = node("investments", "Investments", {
    valuation,
    change: valuation,
    children: [
      node("stocks", "Stocks", {
        valuation: gain,
        change: gain,
        target: { kind: "valuation", accountId: "stocks" },
      }),
      node("bonds", "Bonds", {
        valuation: -loss,
        change: -loss,
        target: { kind: "valuation", accountId: "bonds" },
      }),
    ],
  });
  const allocation = [
    node("bank", "Bank", {
      opening: opening - 20000,
      movement,
      change: movement,
      closing: opening - 20000 + movement,
      target: { kind: "ledger", accountId: "bank" },
    }),
    {
      ...investments,
      opening: 20000,
      closing: 20000 + valuation,
      children: investments.children.map((n) => ({
        ...n,
        opening: 10000,
        closing: 10000 + n.valuation,
        target: { kind: "ledger" as const, accountId: n.id },
      })),
    },
  ];
  const sources = (children: FundNode[]) => [
    ...(transactions
      ? base.sources.accountStructure.filter((n) => n.id !== "valuation")
      : []),
    node("valuation", "Gains/Losses", {
      valuation,
      change: valuation,
      children,
    }),
  ];
  return {
    ...base,
    movement,
    valuation,
    change,
    afterFlow: opening + movement,
    closing: opening + change,
    inflows: transactions ? base.inflows : 0,
    outflows: transactions ? base.outflows : 0,
    allocation: { accountStructure: allocation, assetClass: allocation },
    sources: {
      accountStructure: sources([investments]),
      assetClass: sources([
        node("equities", "Equities", {
          valuation: gain,
          change: gain,
          children: [
            { ...investments.children[0]!, accountGroupPath: ["Investments"] },
          ],
        }),
        node("fixed", "Fixed Income", {
          valuation: -loss,
          change: -loss,
          children: [
            { ...investments.children[1]!, accountGroupPath: ["Investments"] },
          ],
        }),
      ]),
    },
  };
}
