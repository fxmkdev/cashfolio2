import { _Theme } from "ag-charts-community";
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
  previousPeriod?: string,
  tree = comparisonTree(current, prior, labelFor),
  averages = monthly,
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
        averages: {
          count: sharedAverage ? 3 : 12,
          ranges: [],
          income: averages,
          expense: averages,
        },
        comparison: {
          sharedAverage,
          values: prior,
          label: sharedAverage
            ? "Average (3 Years)"
            : previousPeriod
              ? "Previous Period"
              : "Historical Average",
          caption: "",
          previousPeriod,
        },
        selectedBreakdown: "expense",
        selectedChartType: "bar",
        drillPathByBreakdown: { income: [], expense: path, cashFlow: [] },
        setDrillPathByBreakdown: setPath,
      }).chartOptions,
  );
  const [now, baseline] = getBarSeries(options);
  function click(series: typeof now) {
    const listener = series.listeners!.seriesNodeDoubleClick!;
    listener({
      datum: series.data!.at(-1),
      event: new Event("dblclick"),
    } as Parameters<typeof listener>[0]);
  }
  return { now, baseline, click, onOpen, setPath, options };
}
test.each(["2026-01", undefined])(
  "uses the category palette and mutes only the comparison for %s",
  (period) => {
    const { now, baseline, options } = chart([], period);
    expect(options.legend?.enabled).toBe(false);
    expect(now.fillOpacity).toBe(1);
    expect(baseline.fillOpacity).toBe(0.55);
    const { fills } = _Theme.getChartTheme("ag-default").palette;
    for (const series of [now, baseline]) {
      const style = series.itemStyler!;
      series.data!.forEach((datum, i) => {
        expect(style({ datum } as Parameters<typeof style>[0])).toMatchObject({
          fill: fills[i],
          stroke: fills[i],
        });
      });
    }
  },
);

test.each([19.2, 20])(
  "hides shares for a nonpositive net after a %s refund",
  (refund) => {
    const tree = comparisonTree(
      {
        hierarchy: [],
        tableHierarchy: [12.8, 6.4, -refund].map((amount, i) => ({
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
    const { now } = chart([], "2026-01", tree);
    expect(now.data?.map((row) => row.percentageLabel)).toEqual([
      "—",
      "—",
      "—",
      "—",
    ]);
  },
);

test("a shared yearly average keeps the marker and appears just once in paired tooltips", () => {
  const { now, baseline } = chart(
    ["group:leisure"],
    undefined,
    undefined,
    prior,
    true,
  );
  expect(now.data![0]).toMatchObject({ baseline: 800, markerValue: 800 });
  const renderer = baseline.tooltip!.renderer!;
  expect(
    renderer({ datum: baseline.data![0] } as Parameters<typeof renderer>[0]),
  ).toMatchObject({
    heading: "Travel",
    data: [
      { value: "$0.00" },
      { label: "Average (3 Years)", value: "$800.00" },
      { label: "Change", value: "-$800.00 (-100%)" },
      { label: "Share" },
    ],
  });
});

test("a refund after an idle month keeps its marker and average tooltip", () => {
  const tree = comparisonTree(
    {
      hierarchy: [],
      tableHierarchy: [
        {
          id: travel.id,
          label: travel.name,
          kind: "account",
          amount: -20,
          children: [],
        },
      ],
    },
    { skipped: 0, total: 0, rows: [] },
    labelFor,
  );
  const { now } = chart([], "2026-01", tree, {
    total: -10,
    skipped: 0,
    rows: [{ ...travel, parentId: undefined, average: -10 }],
  });
  expect(now.errorBar?.yLowerKey).toBe("markerValue");
  expect(now.data?.[0]).toMatchObject({
    current: -20,
    baseline: 0,
    markerValue: -10,
    comparison: { average: "-$10.00", difference: "-$10.00" },
  });
});

test("either bar drills into a comparison-only group and exposes the monthly marker on the current series", () => {
  const { now, baseline, click, setPath } = chart();
  expect(now).toMatchObject({
    grouped: true,
    yKey: "current",
    errorBar: { yLowerKey: "markerValue" },
  });
  expect(baseline).toMatchObject({
    grouped: true,
    yKey: "baseline",
    yName: "Historical Average",
  });
  expect(baseline.errorBar).toBeUndefined();
  expect(now.data![0].changeLabel).toBe("+$1,900.00");
  const style = now.errorBar!.itemStyler!;
  expect(now.data![0].markerValue).toBe(1900);
  expect(
    style({ datum: now.data![0] } as Parameters<typeof style>[0]),
  ).toMatchObject({ visible: false });
  expect(now.data!.at(-1)?.markerValue).toBe(100);
  expect(
    style({ datum: now.data!.at(-1) } as Parameters<typeof style>[0]),
  ).toEqual({});
  expect(now.data!.at(-1)).toMatchObject({
    id: "group:leisure",
    current: 0,
    baseline: 800,
    average: 100,
  });
  click(baseline);
  expect(setPath.mock.calls[0][0]({ expense: [] })).toEqual({
    expense: ["group:leisure"],
  });
});
test("tooltips distinguish the period change from the monthly average and both bars open the right ledger", () => {
  const { now, baseline, click, onOpen } = chart(["group:leisure"], "2026-01");
  const renderer = baseline.tooltip!.renderer!;
  expect(
    renderer({ datum: baseline.data![0] } as Parameters<typeof renderer>[0]),
  ).toMatchObject({
    heading: "Travel",
    data: [
      { value: "$0.00" },
      { label: "Previous Period", value: "$800.00" },
      { label: "Change", value: "-$800.00 (-100%)" },
      { label: "Share" },
      { label: "Monthly Average", value: "$100.00" },
      { label: "Difference from Average", value: "-$100.00 (-100%)" },
    ],
  });
  click(baseline);
  click(now);
  expect(onOpen.mock.calls).toEqual([["travel", "2026-01"], ["travel"]]);
  const historical = chart(["group:leisure"]);
  historical.click(historical.baseline);
  expect(historical.onOpen).not.toHaveBeenCalled();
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
  expect(tree.byId?.get("account:fees")).toMatchObject({
    value: null,
    baseline: 0,
  });
  expect(tree.byId?.get("account:travel")).toMatchObject({
    value: 0,
    baseline: null,
  });
});
