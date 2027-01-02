import { expect, test } from "vitest";
import { parseExplicitPeriodSelection } from "@/shared/reporting/period";
import { resolveBookingPeriodRange } from "@/shared/transactions/transaction-period";
import { historyPointChoices, historyPointPeriod } from "./point-navigation";

import { historySummary } from "./summary";
import { historyBatch, olderBook } from "./card.story-fixtures";

const book = {
  minBookingDate: "2021-03-14T00:00:00.000Z",
  periodDateRange: { from: "2026-03-01", to: "2026-03-27" },
};

test("only labels a selected flow as partial when its pricing evidence warrants it", () => {
  const incomplete = { flows: true, balances: false };
  const [a, b, c] = historyBatch.points;
  const points = [
    { ...a, incomplete },
    { ...b, incomplete, valuation: { income: "unavailable" as const } },
    { ...c, incomplete, valuation: { expenses: "unavailable" as const } },
  ];
  const choices = historyPointChoices(points, book, "expenses", "en-US");
  expect(choices.map((item) => [item.value, item.issue])).toEqual([
    ["2026-01", "partial"],
    ["2026-02", undefined],
  ]);
});

test("uses full-range pricing for partial Yearly choices even when March is priced", () => {
  const groceries = historyBatch.scopeOptions.expenses[1];
  function choices(issue?: "partial" | "unavailable", scoped = false) {
    const expenses = issue === "partial" ? 600 : 0;
    const overview = {
      ...olderBook,
      stats: { ...olderBook.stats, expenses: scoped ? 800 : expenses },
      historyScopeTotals: {
        ...olderBook.historyScopeTotals,
        expenses: { [groceries.value]: expenses },
      },
      historyFlowValuation: issue && {
        expenses: {
          total: scoped ? ("partial" as const) : issue,
          [groceries.value]: issue,
        },
      },
    };
    const summary = historySummary(
      overview,
      historyBatch.points,
      "expenses",
      scoped ? groceries : undefined,
    );
    if (summary.total === undefined) throw new Error("Expected a flow total");
    const points = [
      {
        ...historyBatch.points[0],
        periodValue: "2026",
        periodEndDate: "2026-03-27",
        expenses: summary.total,
        valuation: { expenses: summary.issue },
      },
    ];
    return historyPointChoices(points, overview, "expenses", "en-US");
  }
  expect(choices("unavailable")).toEqual([]);
  expect(choices("unavailable", true)).toEqual([]);
  expect(choices("partial", true)[0]).toMatchObject({
    amount: 600,
    issue: "partial",
  });
  expect(choices()[0]).toMatchObject({ amount: 0, issue: undefined });
});

test("excludes unpriced monthly and prior closes while preserving a measured zero and fully valued account", () => {
  const incomplete = { flows: false, balances: true };
  const points = historyBatch.points.map((point, index) => ({
    ...point,
    incomplete,
    netWorth: index === 2 ? 90 : 0,
    valuation:
      index === 0
        ? { netWorth: "unavailable" as const }
        : { liabilities: "unavailable" as const },
  }));
  const earlier = points.map((point, i) => ({
    ...point,
    periodValue: String(2023 + i),
    periodEndDate: 2023 + i + "-03-27",
  }));
  for (const series of [points, earlier]) {
    const choices = historyPointChoices(series, olderBook, "netWorth", "en-US");
    expect(choices.map((item) => item.value)).not.toContain(
      series[0].periodValue,
    );
    expect(
      choices.slice(0, 2).map((item) => [item.amount, item.issue]),
    ).toEqual([
      [0, undefined],
      [90, undefined],
    ]);
  }
});

test("formats exact intervals in the user's locale without changing their destinations", () => {
  const points = [
    ["2026-01", "2026-01-01", "2026-01-31"],
    ["2024", "2024-01-01", "2024-12-31"],
    ["12m-2026-03", "2025-04-01", "2026-03-31"],
    ["2025-01", "2025-01-05", "2025-01-31"],
    ["2026", "2026-01-01", "2026-03-27"],
    ["2025", "2025-01-01", "2025-02-28"],
  ].map(([periodValue, periodStartDate, periodEndDate]) => ({
    ...historyBatch.points[0],
    periodValue,
    periodStartDate,
    periodEndDate,
  }));
  const english = historyPointChoices(points, book, "netWorth", "en-US");
  expect(english.map((item) => item.label.replaceAll(/\s*–\s*/g, "–"))).toEqual(
    [
      "January 2026",
      "2024",
      "Apr 2025–Mar 2026",
      "Jan 5–31, 2025",
      "Jan 1–Mar 27, 2026",
      "Jan 1–Feb 28, 2025",
    ],
  );
  const german = historyPointChoices(points, book, "netWorth", "de-DE");
  expect(german[0]).toMatchObject({
    label: "Januar 2026",
    close: "31.01.2026",
  });
  expect(german.map((item) => item.period)).toEqual(
    english.map((item) => item.period),
  );
});

test.each([
  ["2026-02", undefined, "2026-02-28", "2026-02", false],
  ["2026-03", undefined, "2026-03-27", "months_2026-03-01_2026-03-27", true],
  ["2021-03", undefined, "2021-03-31", "months_2021-03-14_2021-03-31", false],
  [
    "2025-07",
    "2025-07-06",
    "2025-07-31",
    "months_2025-07-06_2025-07-31",
    false,
  ],
  ["2024", undefined, "2024-12-31", "2024", false],
  ["2024", "2024-01-01", "2024-02-29", "years_2024-01-01_2024-02-29", false],
  ["2025", "2025-07-06", "2025-12-31", "years_2025-07-06_2025-12-31", false],
  ["12m-2024-02", "2023-03-01", "2024-02-29", "12m-2024-02", false],
  [
    "12m-2022-02",
    "2021-03-01",
    "2022-02-28",
    "months_2021-03-14_2022-02-28",
    false,
  ],
] as const)(
  "pins %s from %s through %s",
  (periodValue, periodStartDate, to, period, current) => {
    const result = historyPointPeriod(
      { periodValue, periodStartDate, periodEndDate: to + "T00:00:00.000Z" },
      book,
    );
    expect(result).toMatchObject({ period, current, to });
    const selection = parseExplicitPeriodSelection(result!.period)!;
    const dates = resolveBookingPeriodRange(
      selection,
      new Date(book.minBookingDate),
      new Date("2027-08-01"),
    );
    expect(dates.from).toEqual(new Date(result!.from));
    expect(dates.toExclusive).toEqual(new Date(to + "T24:00:00.000Z"));
  },
);

test("opens calendar years while identifying a rolling report's exact overlap", () => {
  const overview = {
    ...olderBook,
    periodDateRange: { from: "2024-07-01", to: "2025-06-30" },
  };
  const points = ["2023", "2024", "2025"].map((periodValue) => ({
    ...historyBatch.points[0],
    periodValue,
    periodEndDate: periodValue + "-12-31",
  }));
  const choices = historyPointChoices(points, overview, "expenses", "en-US");
  expect(choices.map((c) => c.period)).toEqual(["2023", "2024", "2025"]);
  expect(choices.map((c) => c.overlap)).toEqual([
    undefined,
    expect.stringMatching(/Jul 1.*Dec 31, 2024/),
    expect.stringMatching(/Jan 1.*Jun 30, 2025/),
  ]);
});

test("rejects opening baselines and periods outside the book", () => {
  for (const periodValue of [
    "opening-balance:2021-03-13",
    "2021-03",
    "2021-02",
  ]) {
    expect(
      historyPointPeriod({ periodValue, periodEndDate: "2021-03-13" }, book),
    ).toBeUndefined();
  }
});

test("uses a lifetime pin for years before the calendar picker starts", () => {
  const point = {
    periodValue: "0100",
    periodStartDate: "0100-09-01",
    periodEndDate: "0100-12-31",
  };
  expect(
    historyPointPeriod(point, {
      ...book,
      minBookingDate: point.periodStartDate,
    })?.period,
  ).toBe("all-time_0100-09-01_0100-12-31");
});
