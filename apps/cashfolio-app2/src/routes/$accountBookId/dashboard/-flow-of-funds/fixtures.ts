import type { FundNode, FundSummary } from "@/shared/reporting/flow-of-funds";
import { moneyRound2, moneySubtract, moneySum } from "@/shared/money";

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

function group(id: string, label: string, child: FundNode): FundNode {
  return {
    ...child,
    id,
    label,
    accountGroupPath: undefined,
    netWeight: undefined,
    target: undefined,
    children: [child],
  };
}

export function source(label: string, value: number) {
  return node(label, label, {
    inflows: Math.max(value, 0),
    outflows: Math.max(-value, 0),
    movement: value,
    change: value,
    target: { kind: "source", accountId: label },
  });
}

function categories() {
  return [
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
}

function exampleSources(
  cash: boolean,
  valuation: number,
): FundSummary["sources"] {
  const transactions = categories();
  const investment = {
    ...source("Investments", -400),
    inflows: 200,
    outflows: 600,
    netWeight: "-400",
  };
  const equities = group(
    "equities",
    "Equities",
    group("fund", "ETF", {
      ...investment,
      accountGroupPath: ["Brokerage"],
    }),
  );
  const bank = node("bank", "Bank", {
    valuation,
    change: valuation,
    target: { kind: "valuation", accountId: "bank" },
  });
  const deposits = group(
    "cash",
    "Cash & Cash Equivalents",
    group("currency", "CHF", {
      ...bank,
      accountGroupPath: ["Banking"],
    }),
  );
  return {
    accountStructure: [
      ...transactions,
      ...(cash ? [group("brokerage", "Brokerage", investment)] : []),
      group("valuation", "Gains/Losses", bank),
    ],
    assetClass: [
      ...transactions,
      ...(cash ? [equities] : []),
      group("valuation", "Gains/Losses", deposits),
    ],
  };
}

export function exampleFunds(cash: boolean): FundSummary {
  const inflows = cash ? 8200 : 8000;
  const outflows = cash ? 6100 : 5500;
  const opening = cash ? 11000 : 240800;
  const valuation = cash ? 40 : 1700;
  return summary({
    inflows,
    outflows,
    opening,
    valuation,
    movement: inflows - outflows,
    sources: exampleSources(cash, valuation),
  });
}

export function smallBranchFunds() {
  const sources = [
    source("Salary", 10000),
    source("Housing", -4990),
    node("hobbies", "Hobbies", {
      outflows: 20,
      movement: -20,
      change: -20,
      children: [
        source("Art Classes and Supplies for Weekend Workshops", -6.25),
        source("Books", -13.75),
      ],
    }),
    source("Transport", -4990),
  ];
  return summary({
    inflows: 10000,
    outflows: 10000,
    opening: 11000,
    valuation: 0,
    movement: 0,
    sources: { accountStructure: sources, assetClass: sources },
  });
}

export function reserveFunds(
  reserves: { name: string; inflows: number; outflows: number }[],
) {
  const children = reserves.map(({ name, inflows, outflows }) => {
    const net = moneySubtract(inflows, outflows);
    return {
      ...source(name, moneyRound2(net).toNumber()),
      inflows: moneyRound2(inflows).toNumber(),
      outflows: moneyRound2(outflows).toNumber(),
      netWeight: net.toString(),
    };
  });
  const received = moneySum(reserves.map((r) => r.inflows));
  const paid = moneySum(reserves.map((r) => r.outflows));
  const movement = moneyRound2(received.minus(paid)).toNumber();
  const amounts = {
    inflows: moneyRound2(received).toNumber(),
    outflows: moneyRound2(paid).toNumber(),
    movement,
  };
  const accounts = node("reserves", "Reserves", {
    ...amounts,
    change: movement,
    children,
  });
  return summary({
    ...amounts,
    opening: 11000,
    valuation: 0,
    sources: {
      accountStructure: [accounts],
      assetClass: [
        group("unclassified", "Unclassified", {
          ...accounts,
          id: "chf",
          label: "CHF",
        }),
      ],
    },
  });
}

function summary({
  inflows,
  outflows,
  opening,
  movement,
  valuation,
  sources,
}: Pick<
  FundSummary,
  "inflows" | "outflows" | "opening" | "movement" | "valuation" | "sources"
>): FundSummary {
  const change = movement + valuation;
  const account = node("bank", "Bank", {
    opening,
    closing: opening + change,
    movement,
    change,
    valuation,
    target: { kind: "ledger", accountId: "bank" },
  });
  return {
    opening,
    closing: opening + change,
    afterFlow: opening + movement,
    valuation,
    movement,
    change,
    inflows,
    outflows,
    partial: false,
    estimated: false,
    difference: 0,
    allocationDifference: 0,
    sourceDifference: 0,
    allocation: {
      accountStructure: [group("banking", "Banking", account)],
      assetClass: [group("cash", "Cash & Cash Equivalents", account)],
    },
    sources,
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
  const flows = transactions ? categories() : [];
  const sources = (children: FundNode[]) => [
    ...flows,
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
        group("equities", "Equities", {
          ...investments.children[0]!,
          accountGroupPath: ["Investments"],
        }),
        group("fixed", "Fixed Income", {
          ...investments.children[1]!,
          accountGroupPath: ["Investments"],
        }),
      ]),
    },
  };
}
