import { expect, it } from "vitest";
import { englishReportT } from "@/shared/reporting/report-test-support";
import { baseOverview } from "./-page-view.story-fixtures";
import { historyBatch, olderBook } from "./-history/card.story-fixtures";
import { matchesComparisons, priorWindows } from "./-history/yearly-history";
import { summaryComparisons } from "./-summary-comparisons";

const currency = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "EUR",
});
const january = historyBatch.points[0];
const december = {
  ...january,
  periodValue: "2025-12",
  periodEndDate: "2025-12-31",
  expenses: 0,
  netWorth: 0,
};

it("omits unpriced changes and distinguishes a partial zero from a measured zero", () => {
  const comparisons = summaryComparisons(
    {
      ...baseOverview,
      selectedGranularity: "year",
      periodDateRange: { from: "2026-01-01", to: "2026-02-28" },
      stats: { ...baseOverview.stats, expenses: 0, income: 0, gainsLosses: 0 },
      flowValuation: {
        expenses: { total: "unavailable" },
        income: { total: "partial" },
      },
    },
    "previous",
    [january],
    currency,
    englishReportT,
  );
  expect(comparisons.change("expenses")).toBeUndefined();
  expect(comparisons.change("income")).toBe("-€2,500.00 (-100%) ⚠");
  expect(comparisons.change("gainsLosses")).toBe("-€500.00 (-100%)");
});

it.each([undefined, { expenses: "unavailable" as const }])(
  "keeps the shared warning and numeric baseline with comparison evidence %j",
  (valuation) => {
    const comparisons = summaryComparisons(
      {
        ...olderBook,
        periodDateRange: { from: "2026-01-01", to: "2026-02-28" },
        stats: { ...olderBook.stats, expenses: 100 },
      },
      "previous",
      [
        {
          ...january,
          periodValue: "2025",
          periodEndDate: "2025-02-28",
          expenses: 0,
          valuation,
          incomplete: { flows: true, balances: false },
        },
      ],
      currency,
      englishReportT,
    );
    expect(comparisons.incomplete).toBe(true);
    expect(comparisons.change("expenses")).toBe("+€100.00");
  },
);

it("keeps Previous Period identical when reusing a longer monthly History response", () => {
  const report = {
    ...baseOverview,
    stats: { ...baseOverview.stats, expenses: 100 },
  };
  const previous = {
    ...january,
    expenses: 0,
    incomplete: { flows: true, balances: false },
  };
  for (const points of [
    [previous],
    [
      december,
      { ...previous, valuation: { expenses: "unavailable" as const } },
    ],
  ]) {
    const comparison = summaryComparisons(
      report,
      "previous",
      points,
      currency,
      englishReportT,
    );
    expect(comparison.incomplete).toBe(true);
    expect(comparison.change("expenses")).toBe("+€100.00");
  }
});

it("uses the current book values and previous month for all nine cards", () => {
  const comparisons = summaryComparisons(
    baseOverview,
    "previous",
    [january],
    currency,
    englishReportT,
  );
  expect(comparisons.caption).toContain("Jan");
  expect(comparisons.closingCaption).toContain("Jan 31, 2026");
  expect(comparisons.change("totalReturn")).toBe("+€2,700.00 (+180%)");
  expect(comparisons.change("savings")).toBe("+€1,500.00 (+150%)");
  expect(comparisons.change("cashFlow")).toBe("+€1,500.00 (+250%)");
  expect(comparisons.change("income")).toBe("+€5,500.00 (+220%)");
  expect(comparisons.change("expenses")).toBe("+€4,000.00 (+266.7%)");
  expect(comparisons.change("gainsLosses")).toBe("+€1,200.00 (+240%)");
  expect(comparisons.change("netWorth")).toBe("+€2,700.00 (+1.1%)");
  expect(comparisons.change("assets")).toBe("+€4,000.00 (+1.3%)");
  expect(comparisons.change("liabilities")).toBe("+€1,300.00 (+2%)");
});

it("includes covered zero months and only uses the last closing balance", () => {
  const comparisons = summaryComparisons(
    baseOverview,
    "average",
    [december, january],
    currency,
    englishReportT,
  );
  expect(comparisons.incomplete).toBe(false);
  expect(comparisons.caption).toMatch(
    /Average \(2 Months\) · Dec 2025\s*–\s*Jan 2026/,
  );
  expect(comparisons.ranges).toHaveLength(2);
  expect(comparisons.closingDate).toBe("Jan 31, 2026");
  expect(comparisons.change("expenses")).toBe("+€4,750.00 (+633.3%)");
  expect(comparisons.change("netWorth")).toBe("+€2,700.00 (+1.1%)");
});

it("shows the cutoff and the actual shorter February in a partial monthly average", () => {
  const overview = {
    ...baseOverview,
    minBookingDate: "2023-12-15",
    periodDateRange: { from: "2024-03-01", to: "2024-03-30" },
  };
  const comparisons = summaryComparisons(
    overview,
    "average",
    [january, january, january],
    currency,
    englishReportT,
  );
  expect(comparisons.caption).toMatch(
    /2 Months.*Jan.*Feb.*2024.*day 30 or month end if earlier/,
  );
  expect(comparisons.ranges).toEqual([
    expect.stringMatching(/Jan 1\s*–\s*30, 2024/),
    expect.stringMatching(/Feb 1\s*–\s*29, 2024/),
  ]);
  expect(comparisons.closingDate).toBe("Feb 29, 2024");
  const midMonth = summaryComparisons(
    {
      ...overview,
      periodDateRange: { ...overview.periodDateRange, to: "2024-03-15" },
    },
    "average",
    [january, january],
    currency,
    englishReportT,
  );
  expect(midMonth.caption).toContain("through day 15 of each month");
});

it.each([
  [
    "year",
    "2026-01-01",
    "2026-03-15",
    /2023.*2025, through Mar 15 each year/,
    /Jan 1.*Mar 15, 2023/,
  ],
  [
    "year",
    "2024-01-01",
    "2024-02-29",
    /2021.*2023, through Feb 28 each year/,
    /Jan 1.*Feb 28, 2021/,
  ],
  ["year", "2026-01-01", "2026-12-31", /2023.*2025$/, /Jan 1.*Dec 31, 2023/],
  [
    "rolling",
    "2025-03-01",
    "2026-02-28",
    /Mar 2022.*Feb 2025$/,
    /Mar 1, 2022.*Feb 28, 2023/,
  ],
] as const)(
  "describes the %s average ending before %s",
  (selectedGranularity, from, to, caption, firstRange) => {
    const overview = {
      ...baseOverview,
      selectedGranularity,
      minBookingDate: "2020-01-01",
      periodDateRange: { from, to },
    };
    const comparisons = summaryComparisons(
      overview,
      "average",
      [january, january, january],
      currency,
      englishReportT,
    );
    expect(comparisons.caption).toContain("Average (3 Years)");
    expect(comparisons.caption).toMatch(caption);
    expect(comparisons.ranges).toHaveLength(3);
    expect(comparisons.ranges[0]).toMatch(firstRange);
  },
);

it("warns only for incomplete flows or balances used by the selected comparison", () => {
  const flowGap = { flows: true, balances: false };
  const closingGap = { flows: false, balances: true };
  const incomplete = (
    mode: "previous" | "average",
    points: (typeof january)[],
  ) =>
    summaryComparisons(baseOverview, mode, points, currency, englishReportT)
      .incomplete;

  const older = { ...december, incomplete: flowGap };
  expect(incomplete("average", [older, january])).toBe(true);
  expect(incomplete("previous", [older, january])).toBe(false);
  expect(
    incomplete("average", [{ ...december, incomplete: closingGap }, january]),
  ).toBe(false);
  expect(incomplete("average", [{ ...january, incomplete: flowGap }])).toBe(
    false,
  );
  expect(incomplete("average", [{ ...january, incomplete: closingGap }])).toBe(
    true,
  );
});

it("excludes partial opening flows and still uses a valid closing balance", () => {
  const overview = {
    ...baseOverview,
    minBookingDate: "2026-01-15",
    hasCashAccounts: false,
  };
  for (const mode of ["previous", "average"] as const) {
    const comparisons = summaryComparisons(
      overview,
      mode,
      [{ ...january, incomplete: { flows: true, balances: false } }],
      currency,
      englishReportT,
    );
    expect(comparisons.incomplete).toBe(false);
    expect(comparisons.caption).toMatch(/history|at least two/);
    expect(comparisons.ranges).toEqual([]);
    expect(comparisons.closingDate).toBe("Jan 31, 2026");
    expect(comparisons.change("expenses")).toBe("—");
    expect(comparisons.change("cashFlow")).toBeUndefined();
    expect(comparisons.change("netWorth")).toBe("+€2,700.00 (+1.1%)");
  }
  const empty = summaryComparisons(
    overview,
    "previous",
    [],
    currency,
    englishReportT,
  );
  expect(empty.closingCaption).toBeUndefined();
  expect(empty.change("assets")).toBe("—");
});

it("keeps changes in amount when a percentage would be misleading", () => {
  const comparisons = summaryComparisons(
    baseOverview,
    "previous",
    [{ ...january, savings: -100, income: 0 }],
    currency,
    englishReportT,
  );
  expect(comparisons.change("savings")).toBe("+€2,600.00");
  expect(comparisons.change("income")).toBe("+€8,000.00");
});

it("validates the number of months, cutoff and revision before reusing a batch", () => {
  const batch = { ...historyBatch, points: [january] };
  expect(matchesComparisons(baseOverview, batch, 1)).toBe(true);
  expect(matchesComparisons(baseOverview, batch, 12)).toBe(false);
  expect(
    matchesComparisons(baseOverview, { ...batch, revision: "old" }, 1),
  ).toBe(false);
  expect(
    matchesComparisons(
      baseOverview,
      { ...batch, points: [{ ...january, periodEndDate: "2026-01-30" }] },
      1,
    ),
  ).toBe(false);
});

it("matches elapsed days independently for each month including leap February", () => {
  const march = {
    ...baseOverview,
    periodDateRange: { from: "2024-03-01", to: "2024-03-30" },
  };
  const months = priorWindows(march);
  expect(months).toHaveLength(12);
  expect(months[0].from).toBe("2023-03-01");
  expect(months.slice(-2).map((w) => w.to)).toEqual([
    "2024-01-30",
    "2024-02-29",
  ]);
  expect(priorWindows({ ...march, minBookingDate: "2024-02-18" })).toHaveLength(
    1,
  );
  expect(
    priorWindows({
      ...march,
      periodDateRange: { from: "2024-03-01", to: "2024-03-15" },
      minBookingDate: "2024-02-18",
    }),
  ).toHaveLength(0);
  expect(priorWindows(baseOverview, 1)[0].to).toBe("2026-01-31");
});

it("scales the change in spending but keeps the percentage and closing balance in all units", () => {
  const current = {
    ...olderBook,
    selectedGranularity: "multi-year" as const,
    selectedYear: 2025,
    selectedMonth: null,
    periodDateRange: { from: "2023-01-01", to: "2025-12-31" },
    multiYear: { requestedYears: 3 as const, yearCount: 3, monthCount: 36 },
    minBookingDate: "2020-01-01",
    stats: { ...olderBook.stats, expenses: 21600, endOfPeriodNetWorth: 15000 },
  };
  expect(priorWindows(current)).toEqual([
    { from: "2020-01-01", to: "2022-12-31", periodValue: "3y-2022" },
  ]);
  const previous = {
    ...january,
    expenses: 18000,
    netWorth: 10000,
    periodEndDate: "2022-12-31",
    periodValue: "3y-2022",
  };
  for (const [divisor, amount] of [
    [1, "3,600"],
    [3, "1,200"],
    [36, "100"],
  ] as const) {
    const changes = summaryComparisons(
      current,
      "previous",
      [previous],
      currency,
      englishReportT,
      { divisor, overDuration: (total) => total + " over " + divisor },
    );
    const detail = divisor === 1 ? "" : " · +€3,600.00 over " + divisor;
    expect(changes.change("expenses")).toBe(
      "+€" + amount + ".00 (+20%)" + detail,
    );
    expect(changes.change("netWorth")).toBe("+€5,000.00 (+50%)");
  }
  expect(priorWindows({ ...current, minBookingDate: "2020-01-02" })).toEqual(
    [],
  );
});

it("matches one manual period by date, revision and currency and keeps the report divisor", () => {
  const mode = "months_2025-12-01_2025-12-31";
  const batch = {
    ...historyBatch,
    points: [{ ...december, expenses: 100, netWorth: 1000 }],
  };
  const overview = {
    ...baseOverview,
    stats: { ...baseOverview.stats, expenses: 300, endOfPeriodNetWorth: 1200 },
  };
  expect(matchesComparisons(overview, batch, 1, mode)).toBe(true);
  for (const stale of [
    { revision: "old" },
    { referenceCurrency: "USD" },
    { points: [january] },
    { points: [{ ...december, periodEndDate: "2025-12-30" }] },
  ]) {
    expect(matchesComparisons(overview, { ...batch, ...stale }, 1, mode)).toBe(
      false,
    );
  }
  const result = summaryComparisons(
    overview,
    mode,
    batch.points,
    currency,
    englishReportT,
    { divisor: 2, overDuration: (total) => total + " over 2 months" },
  );
  expect(result.change("expenses")).toBe(
    "+€100.00 (+200%) · +€200.00 over 2 months",
  );
  expect(result.change("netWorth")).toBe("+€200.00 (+20%)");
  expect(result.closingDate).toBe("Dec 31, 2025");
});
