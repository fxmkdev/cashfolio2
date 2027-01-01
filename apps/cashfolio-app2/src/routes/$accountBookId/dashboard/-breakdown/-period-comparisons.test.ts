import { test, expect, vi } from "vitest";
import {
  commonArgs,
  getBarSeries,
  renderChartOptions,
} from "./-breakdown-chart-test-helpers";
import {
  comparisonTree,
  flattenBreakdownHierarchyRows,
} from "./-breakdown-table-rows";
import { usePeriodBreakdownViewModel } from "./-period-breakdown-view-model";
import type { CategoryAverages } from "./-use-breakdown-averages";

const travel = {
  id: "account:travel",
  name: "Travel",
  kind: "account" as const,
  parentId: "group:leisure",
  average: 800,
};
const prior: CategoryAverages = {
  total: 800,
  skipped: 0,
  rows: [
    travel,
    {
      id: "group:leisure",
      kind: "group",
      name: "Leisure",
      parentId: undefined,
      average: 800,
    },
  ],
};
const monthly: CategoryAverages = {
  total: 100,
  skipped: 0,
  rows: prior.rows.map((row) => ({ ...row, average: 100 })),
};
const labelFor = (_id: string, name: string) => name;
const current = commonArgs.overview.expenseBreakdown;

test("merges current, previous and monthly-only activity by ID while retaining the current order", () => {
  const rows = flattenBreakdownHierarchyRows(
    current.hierarchy,
    {
      ...monthly,
      rows: [
        { ...travel, id: "account:past", parentId: undefined, average: 5 },
        ...monthly.rows,
      ],
    },
    labelFor,
    [],
    {
      ...prior,
      rows: [
        ...prior.rows,
        { ...travel, id: "account:old", parentId: undefined },
      ],
    },
  );
  expect(rows[0]).toMatchObject({
    id: "group:housing",
    value: 1900,
    baseline: 0,
    average: 0,
  });
  expect(rows.slice(-4)).toMatchObject([
    { id: "account:past", value: 0, baseline: 0, average: 5 },
    { id: travel.id, value: 0, baseline: 800, average: 100 },
    { id: "group:leisure", value: 0, baseline: 800, average: 100 },
    { id: "account:old", value: 0, baseline: 800, average: 0 },
  ]);
});

function chart(
  path: string[] = [],
  ledgerPeriod?: string,
  tree = comparisonTree(current, prior, labelFor),
  sharedAverage = false,
) {
  const onOpen = vi.fn(),
    setPath = vi.fn();
  const options = renderChartOptions(
    () =>
      usePeriodBreakdownViewModel({
        ...commonArgs,
        overview: sharedAverage
          ? { ...commonArgs.overview, selectedGranularity: "year" }
          : commonArgs.overview,
        currencyFormatter: new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: "USD",
        }),
        onBreakdownAccountDoubleClick: onOpen,
        tree,
        comparison: {
          sharedAverage,
          values: prior,
          label: sharedAverage
            ? "Average (3 Years)"
            : ledgerPeriod
              ? "Previous Period"
              : "Historical Average",
          caption: "",
          ledgerPeriod,
        },
        selectedBreakdown: "expense",
        selectedChartType: "bar",
        drillPathByBreakdown: { income: [], expense: path },
        setDrillPathByBreakdown: setPath,
      }).chartOptions,
  );
  const bars = getBarSeries(options);
  function click(
    series: (typeof bars)[number],
    x = series.data![0].amount / 2,
  ) {
    const listener = series.listeners!.seriesNodeDoubleClick!;
    listener({
      datum: series.data!.at(-1),
      event: new Event("dblclick"),
      coordinates: { x: { value: x } },
    } as Parameters<typeof listener>[0]);
  }
  return { bars, click, onOpen, setPath, options };
}

function tooltip(series: ReturnType<typeof getBarSeries>[number]) {
  const renderer = series.tooltip!.renderer!;
  return renderer({ datum: series.data![0] } as Parameters<typeof renderer>[0]);
}

test.each(["2026-01", undefined])(
  "shows one bar and one comparison marker per category for %s",
  (period) => {
    const { bars, options } = chart([], period);
    expect(options.legend?.enabled).toBe(false);
    expect(bars).toHaveLength(current.hierarchy.length + 1);
    for (const bar of bars) {
      expect(bar.data).toHaveLength(1);
      expect(bar.fill).toBeUndefined();
      expect(bar).toMatchObject({
        grouped: false,
        yKey: "amount",
        errorBar: {
          yLowerKey: "baseline",
          yUpperKey: "baseline",
          cap: { length: 20, strokeWidth: 3 },
        },
      });
    }
    expect(bars[0].data![0]).toMatchObject({
      amount: 1900,
      baseline: 0,
      changeLabel: "+$1,900.00",
    });
    expect(bars.at(-1)?.data?.[0]).toMatchObject({
      id: "group:leisure",
      amount: 0,
      baseline: 800,
    });
  },
);

test.each([19.2, 20])(
  "defensively hides shares when an invalid negative row of -%s makes the total nonpositive",
  (invalidAmount) => {
    const tree = comparisonTree(
      {
        hierarchy: [],
        tableHierarchy: [12.8, 6.4, -invalidAmount].map((amount, i) => ({
          id: "account:" + i,
          label: "Category " + i,
          kind: "account",
          amount,
          children: [],
        })),
      },
      prior,
      labelFor,
    );
    const { bars } = chart([], "2026-01", tree);
    expect(bars.map((bar) => bar.data![0].percentageLabel)).toEqual([
      "—",
      "—",
      "—",
      "—",
    ]);
  },
);

test.each([
  ["2026-01", false, "Previous Period"],
  [undefined, false, "Historical Average"],
  [undefined, true, "Average (3 Years)"],
] as const)(
  "shows only the selected comparison in the tooltip for %s (shared average %s)",
  (period, shared, label) => {
    const { bars } = chart(["group:leisure"], period, undefined, shared);
    expect(bars).toHaveLength(1);
    expect(bars[0].data![0]).toMatchObject({ baseline: 800, amount: 0 });
    expect(tooltip(bars[0])).toMatchObject({
      heading: "Travel",
      data: [
        { value: "$0.00" },
        { label, value: "$800.00" },
        { label: "Change", value: "-$800.00 (-100%)" },
        { label: "Share" },
      ],
    });
  },
);

test("a purchase after an idle month has a zero marker and no percentage change", () => {
  const tree = comparisonTree(
    {
      hierarchy: [],
      tableHierarchy: [
        {
          id: travel.id,
          label: travel.name,
          kind: "account",
          amount: 20,
          children: [],
        },
      ],
    },
    { skipped: 0, total: 0, rows: [] },
    labelFor,
  );
  const { bars } = chart([], "2026-01", tree);
  expect(bars[0].errorBar?.yLowerKey).toBe("baseline");
  expect(bars[0].data?.[0]).toMatchObject({
    amount: 20,
    baseline: 0,
    changeLabel: "+$20.00",
  });
});

test("double-click drills into groups and only opens current ledgers", () => {
  const { bars, click, setPath } = chart([], "2026-01");
  click(bars[0]);
  expect(setPath.mock.calls[0][0]({ expense: [] })).toEqual({
    expense: ["group:housing"],
  });
  const drilled = chart(["group:housing"], "2026-01");
  drilled.click(drilled.bars[0]);
  expect(drilled.onOpen.mock.calls).toEqual([["account-rent"]]);
});

test.each([
  [0, 800],
  [100, 800],
  [-100, -800],
  [-100, 800],
  [100, -800],
])(
  "a marker at %s current and %s prior does not open a ledger",
  (amount, average) => {
    const tree = comparisonTree(
      {
        hierarchy:
          amount === 0
            ? []
            : [
                {
                  id: travel.id,
                  kind: "account",
                  label: travel.name,
                  amount,
                  children: [],
                },
              ],
      },
      {
        total: average,
        skipped: 0,
        rows: [{ ...travel, parentId: undefined, average }],
      },
      labelFor,
    );
    const { bars, click, onOpen } = chart([], "2026-01", tree);
    click(bars[0], average);
    expect(onOpen).not.toHaveBeenCalled();
    click(bars[0], amount / 2);
    expect(onOpen).toHaveBeenCalledTimes(amount === 0 ? 0 : 1);
  },
);

test("a comparison beyond the current bar uses its own value and preserves the share", () => {
  const tree = comparisonTree(
    current,
    {
      ...prior,
      rows: [
        {
          id: "group:housing",
          kind: "group",
          name: "Housing",
          parentId: undefined,
          average: 2500,
        },
      ],
    },
    labelFor,
  );
  const { bars } = chart([], undefined, tree);
  const housing = bars[0];
  expect(housing.data![0]).toMatchObject({ amount: 1900, baseline: 2500 });
  expect(tooltip(housing)).toEqual({
    heading: "Housing",
    data: [
      { label: "Amount", value: "$1,900.00" },
      { label: "Historical Average", value: "$2,500.00" },
      { label: "Change", value: "-$600.00 (-24%)" },
      { label: "Share", value: housing.data![0].percentageLabel },
    ],
  });
});

test("an unvalued amount on either side stays unavailable", () => {
  const tree = comparisonTree(
    {
      hierarchy: [],
      unvaluedRows: [
        {
          id: "account:fees",
          name: "Fees",
          parentId: undefined,
          kind: "account",
        },
      ],
    },
    { ...prior, rows: [{ ...travel, parentId: undefined, average: null }] },
    labelFor,
  );
  const { bars } = chart([], "2026-01", tree);
  expect(bars[0].data![0]).toMatchObject({
    amountLabel: "—",
    changeLabel: "—",
    baseline: 0,
  });
  expect(bars[1].errorBar).toBeUndefined();
  expect(bars[1].data![0]).toMatchObject({
    amountLabel: "$0.00",
    changeLabel: "—",
    baselineLabel: "—",
  });
  expect(tree.byId?.get("account:fees")).toMatchObject({
    value: null,
    baseline: 0,
  });
  expect(tree.byId?.get("account:travel")).toMatchObject({
    value: 0,
    baseline: null,
  });
});
