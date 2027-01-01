import { Temporal } from "@/shared/temporal";
import { expect, it, vi } from "vitest";
import { annualFixture } from "./annual-history.test-support";
import { matchesAnnualHistory, loadAnnualHistory } from "./annual-history";

it("rejects mixed snapshots, absent or echoed scopes, truncated and shifted years", () => {
  const { overview, batch } = annualFixture();
  expect(
    matchesAnnualHistory(overview, {
      ...batch,
      points: batch.points.map((point) => ({
        ...point,
        periodEndDate: point.periodEndDate.slice(0, 10),
      })),
    }),
  ).toBe(true);
  const scoped = {
    ...batch,
    scopeSelection: {
      ...batch.scopeSelection,
      expenses: "account:groceries" as const,
    },
  };
  expect(
    matchesAnnualHistory(overview, scoped, "expenses", "account:groceries"),
  ).toBe(true);
  expect(matchesAnnualHistory(overview, scoped, "expenses", "group:food")).toBe(
    false,
  );
  expect(
    matchesAnnualHistory(
      overview,
      { ...scoped, scopeOptions: { ...batch.scopeOptions, expenses: [] } },
      "expenses",
      "account:groceries",
    ),
  ).toBe(false);
  for (const change of [
    { revision: "other" },
    { referenceCurrency: "USD" },
    scoped,
    { points: batch.points.slice(1) },
    { points: batch.points.toReversed() },
    ...[
      { periodEndDate: "2021-12-30" },
      { periodEndDate: "2021-12-31-invalid" },
      { periodEndDate: "2021-12-31T23:30:00-02:00" },
      { incomplete: { balances: true, flows: false } },
    ].map((patch) => ({
      points: [{ ...batch.points[0], ...patch }, ...batch.points.slice(1)],
    })),
  ])
    expect(matchesAnnualHistory(overview, { ...batch, ...change })).toBe(false);
});

it("requests bounded monthly pages and preserves both partial edges and inactive months", async () => {
  const { overview, batch } = annualFixture();
  const from = "2024-12-15",
    to = "2026-08-12";
  const range = {
    ...overview,
    periodDateRange: { from, to },
    multiYear: {
      rangeUnit: "months" as const,
      yearCount: 3,
      monthCount: 0,
      pin: "months_" + from + "_" + to,
      partialYears: true,
    },
  };
  const points = Array.from({ length: 21 }, (_, i) => {
    const start = Temporal.PlainDate.from("2024-12-01").add({ months: i });
    return {
      ...batch.points[0],
      periodValue: start.toPlainYearMonth().toString(),
      periodStartDate: i === 0 ? from : start.toString(),
      periodEndDate:
        i === 20 ? to : start.with({ day: start.daysInMonth }).toString(),
    };
  });
  const read = vi.fn(async ({ before }: { before: string }) =>
    before === "2026-09"
      ? { ...batch, points: points.slice(1), nextBefore: "2025-01" }
      : { ...batch, points: points.slice(0, 1) },
  );
  const result = await loadAnnualHistory(range, read);
  expect(read.mock.calls.map(([params]) => params)).toMatchObject([
    {
      granularity: "month",
      before: "2026-09",
      pageSize: 20,
      lifetimePeriod: "all-time_" + from + "_" + to,
    },
    { before: "2025-01", pageSize: 1 },
  ]);
  expect(result?.points).toEqual(points);
});
