import { expect, it, vi } from "vitest";
import { annualFixture } from "./annual-history.test-support";
import { loadAnnualHistory } from "./annual-history";
import type { ReportHistoryBatch } from "./monthly-history";

function lifetime() {
  const { overview, batch } = annualFixture(105);
  const pin = "all-complete-years_1921-01-01_2025-12-31";
  overview.multiYear = {
    lifetime: "all-complete-years",
    pin,
    yearCount: 105,
    monthCount: 1260,
    partialYears: false,
  };
  overview.minBookingDate = "1920-07-15";
  const points = batch.points.map((p) => ({
    ...p,
    periodStartDate: p.periodValue + "-01-01",
  }));
  const read = vi.fn(
    async ({
      before,
      pageSize,
    }: {
      before: string;
      pageSize: number;
    }): Promise<ReportHistoryBatch> => {
      const end = Number(before) - 1921;
      const start = end - pageSize;
      return {
        ...batch,
        points: points.slice(start, end),
        nextBefore: start ? String(start + 1921) : undefined,
        scopeOptions: start
          ? { ...batch.scopeOptions, expenses: [] }
          : batch.scopeOptions,
        freshness: {
          userId: "u",
          revision: batch.revision,
          utcDay: "2026-07-15",
          publication: "2026-07-14",
          validUntil: 0,
        },
      };
    },
  );
  return { overview, read, points, pin };
}

it("sends and validates padded cursors through the oldest supported year", async () => {
  const { overview, batch } = annualFixture(21);
  overview.periodDateRange = { from: "0100-01-01", to: "0120-12-31" };
  overview.multiYear = {
    lifetime: "all-complete-years",
    pin: "all-complete-years_0100-01-01_0120-12-31",
    yearCount: 21,
    monthCount: 252,
    partialYears: false,
  };
  const points = batch.points.map((p, i) => {
    const periodValue = String(i + 100).padStart(4, "0");
    return {
      ...p,
      periodValue,
      periodStartDate: periodValue + "-01-01",
      periodEndDate: periodValue + "-12-31",
    };
  });
  const cursors: string[] = [];
  const result = await loadAnnualHistory(overview, async ({ before }) => {
    cursors.push(before);
    return before === "0121"
      ? { ...batch, points: points.slice(1), nextBefore: "0101" }
      : { ...batch, points: points.slice(0, 1), nextBefore: undefined };
  });
  expect(cursors).toEqual(["0121", "0101"]);
  expect(result?.points).toEqual(points);
});

it("loads every page in order, retaining a scope only present on the earliest page", async () => {
  const { overview, read, points, pin } = lifetime();
  const result = await loadAnnualHistory(overview, read);
  expect(result?.points).toEqual(points);
  expect(result?.scopeOptions.expenses.map((o) => o.value)).toContain(
    "account:groceries",
  );
  expect(read.mock.calls.map(([w]) => [w.before, w.pageSize])).toEqual([
    ["2026", 20],
    ["2006", 20],
    ["1986", 20],
    ["1966", 20],
    ["1946", 20],
    ["1926", 5],
  ]);
  expect(
    read.mock.calls.every(
      ([w]) => "lifetimePeriod" in w && w.lifetimePeriod === pin,
    ),
  ).toBe(true);
  const scoped = await loadAnnualHistory(
    overview,
    async (window) => {
      const page = await read(window);
      page.scopeSelection = {
        ...page.scopeSelection,
        expenses: "account:groceries",
      };
      return page;
    },
    "expenses",
    "account:groceries",
  );
  expect(scoped?.points).toHaveLength(105);
});

it.each([
  "revision",
  "freshness",
  "currency",
  "user",
  "day",
  "publication",
  "scope",
  "cursor",
  "missing cursor",
  "end",
  "start",
  "short",
  "flags",
  "last cursor",
])("discards every page for a later %s mismatch", async (field) => {
  const { overview, read } = lifetime();
  const result = await loadAnnualHistory(overview, async (window) => {
    const page = await read(window);
    if (field === "last cursor" && !page.nextBefore)
      return { ...page, nextBefore: "1921" };
    if (window.before !== "2006") return page;
    switch (field) {
      case "freshness":
        page.freshness!.revision = "changed";
        break;
      case "revision":
        return { ...page, revision: "stale" };
      case "currency":
        return { ...page, referenceCurrency: "XXX" };
      case "user":
        page.freshness!.userId = "other";
        break;
      case "day":
        page.freshness!.utcDay = "2026-07-16";
        break;
      case "publication":
        page.freshness!.publication = "2026-07-15";
        break;
      case "scope":
        return {
          ...page,
          scopeSelection: {
            ...page.scopeSelection,
            expenses: "account:groceries",
          },
        };
      case "cursor":
        return { ...page, nextBefore: window.before };
      case "missing cursor":
        return { ...page, nextBefore: undefined };
      case "start":
        page.points[0].periodStartDate = "1986-01-02";
        break;
      case "end":
        page.points[0].periodEndDate = "1986-12-30";
        break;
      case "short":
        page.points.pop();
        break;
      case "flags":
        page.points[0].incomplete = { flows: true, balances: false };
        break;
    }
    return page;
  });
  expect(result).toBeNull();
  expect(read).toHaveBeenCalledTimes(field === "last cursor" ? 6 : 2);
});

it("propagates later failures and retries from the beginning", async () => {
  const { overview, read, points } = lifetime();
  await expect(
    loadAnnualHistory(overview, async (window) => {
      if (window.before === "1986") throw new Error("offline");
      return read(window);
    }),
  ).rejects.toThrow("offline");
  expect((await loadAnnualHistory(overview, read))?.points).toEqual(points);
});
