import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { expect, test } from "vitest";
import { parsePeriodSearch } from "@/shared/reporting/report-period-search";
import { parseExplicitPeriodSelection } from "@/shared/reporting/period";
import { resolveBookingPeriodRange } from "@/shared/transactions/transaction-period";
import { parseLedgerSearch } from "../$accountId/-ledger/page-types";
import { parseTransactionsSearch } from "../transactions/-page-types";
import { getReportDetailPeriods } from "./-detail-periods";

function detailRouter(initialEntry: string) {
  const root = createRootRoute();
  const getParentRoute = () => root;
  const report = createRoute({
    getParentRoute,
    path: "/$accountBookId/dashboard",
    validateSearch: parsePeriodSearch,
  });
  const reconciliation = createRoute({
    getParentRoute,
    path: "/$accountBookId/dashboard/gains-losses/$accountId",
    validateSearch: parsePeriodSearch,
  });
  const ledger = createRoute({
    getParentRoute,
    path: "/$accountBookId/$accountId",
    validateSearch: parseLedgerSearch,
  });
  const transactions = createRoute({
    getParentRoute,
    path: "/$accountBookId/transactions",
    validateSearch: parseTransactionsSearch,
  });
  return createRouter({
    routeTree: root.addChildren([report, reconciliation, ledger, transactions]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    isServer: false,
    origin: "http://localhost",
  });
}

test.each([
  ["last-year", "year", null, "2025"],
  ["12m-2025-12", "rolling", 11, "12m-2025-12"],
] as const)(
  "pins actuals for %s without a display unit",
  (_selection, selectedGranularity, selectedMonth, pin) => {
    const periodDateRange = { from: "2025-01-01", to: "2025-12-31" };
    const details = getReportDetailPeriods({
      selectedGranularity,
      selectedYear: 2025,
      selectedMonth,
      periodDateRange,
    });
    expect(details.ledger).toBe(pin);
    expect(details.reconciliation).toBe(pin);
    expect(details.transaction(periodDateRange.to)).toBe(pin);
    expect(details.transaction("2026-01-01")).toBe("2026-01");
  },
);

test.each([
  [3, 2023],
  [5, 2021],
  [10, 2016],
] as const)(
  "pins %i years through category, reconciliation and fund links, Back and reload",
  async (years, first) => {
    const preset = `last-${years}-years`;
    const pin = `${years}y-2025`;
    const from = new Date(`${first}-01-01`);
    const to = new Date("2025-12-31").toISOString();
    const details = getReportDetailPeriods({
      selectedGranularity: "multi-year",
      selectedMonth: null,
      selectedYear: 2025,
      multiYear: {
        requestedYears: years,
        yearCount: years,
        monthCount: years * 12,
      },
      periodDateRange: { from: from.toISOString(), to },
    });
    const router = detailRouter(`/book/dashboard?period=${preset}`);
    await router.load();
    const params = { accountBookId: "book", accountId: "groceries" };
    async function checkDetail() {
      const reload = detailRouter(router.state.location.href);
      await reload.load();
      const value = reload.state.location.search.period;
      expect(value).toBe(pin);
      expect(
        resolveBookingPeriodRange(
          parseExplicitPeriodSelection(value!)!,
          new Date("2010-01-01"),
          new Date("2027-07-15"),
        ),
      ).toEqual({ from, toExclusive: new Date("2026-01-01") });
      router.history.back();
      await router.load();
      expect(router.state.location.search.period).toBe(preset);
    }
    await router.navigate({
      to: "/$accountBookId/$accountId",
      params,
      search: { period: details.ledger },
    });
    await checkDetail();
    await router.navigate({
      to: "/$accountBookId/dashboard/gains-losses/$accountId",
      params: { ...params, accountId: "holding" },
      search: { period: details.reconciliation },
    });
    await checkDetail();
    await router.navigate({
      to: "/$accountBookId/transactions",
      params: { accountBookId: "book" },
      search: { period: details.transaction(to), transactionId: "repair" },
    });
    await checkDetail();
    expect(details.transaction(from.toISOString())).toBe(pin);
    expect(details.transaction("2026-01-01T00:00:00.000Z")).toBe("2026-01");
  },
);

test.each([
  ["all-time", "2012-07-15", "2026-07-14", "2026-07-15", 15, "2012-07-15"],
  [
    "all-complete-years",
    "2013-01-01",
    "2025-12-31",
    "2026-01-01",
    13,
    "2012-07-15",
  ],
  ["all-time", "0100-01-01", "2026-07-14", "2026-07-15", 1927, "0100-01-01"],
  [
    "all-complete-years",
    "0100-01-01",
    "0999-12-31",
    "1000-01-01",
    900,
    "0100-01-01",
  ],
] as const)(
  "keeps both %s boundaries across Back, direct reload and rollover",
  async (kind, from, to, next, count, opening) => {
    const pin = kind + "_" + from + "_" + to;
    const details = getReportDetailPeriods({
      selectedGranularity: "multi-year",
      selectedYear: Number(to.slice(0, 4)),
      selectedMonth: null,
      multiYear: {
        lifetime: kind,
        pin,
        partialYears: kind === "all-time",
        yearCount: count,
        monthCount: kind === "all-time" ? 0 : count * 12,
      },
      periodDateRange: {
        from: new Date(from).toISOString(),
        to: new Date(to).toISOString(),
      },
    });
    const router = detailRouter("/book/dashboard?period=" + kind);
    await router.load();
    expect(details.transaction(next)).toBe(next.slice(0, 7));
    expect(details.transaction(from)).toBe(pin);
    for (const [path, period] of [
      ["groceries", details.ledger],
      ["dashboard/gains-losses/apple", details.reconciliation],
      ["transactions", details.transaction(to)],
    ] as const) {
      await router.navigate({
        href: `/book/${path}?period=${period}&transactionId=repair`,
      });
      const reload = detailRouter(router.state.location.href);
      await reload.load();
      expect(reload.state.location.search.period).toBe(pin);
      expect(
        resolveBookingPeriodRange(
          parseExplicitPeriodSelection(period!)!,
          new Date(opening),
          new Date("2027-01-01"),
        ),
      ).toEqual({ from: new Date(from), toExclusive: new Date(next) });
      router.history.back();
      await router.load();
      expect(router.state.location.search.period).toBe(kind);
    }
  },
);

test("opening a partial July report keeps scheduled bookings outside every detail view", () => {
  const details = getReportDetailPeriods({
    selectedGranularity: "month",
    selectedYear: 2026,
    selectedMonth: 6,
    periodDateRange: { from: "2026-07-01", to: "2026-07-14" },
  });
  const pin = "months_2026-07-01_2026-07-14";
  expect(details.ledger).toBe(pin);
  expect(details.reconciliation).toBe(pin);
  expect(details.transaction("2026-07-14")).toBe(pin);
  const range = (value: string) =>
    resolveBookingPeriodRange(
      parseExplicitPeriodSelection(value)!,
      new Date("2025-01-01"),
      new Date("2026-07-26"),
    );
  expect(range(pin).toExclusive).toEqual(new Date("2026-07-15"));
  expect(range("2026-07").toExclusive).toEqual(new Date("2026-08-01"));
});

test.each(["month", "year"] as const)(
  "omits %s detail links before the first day closes",
  (selectedGranularity) => {
    const details = getReportDetailPeriods({
      selectedGranularity,
      selectedYear: 2026,
      selectedMonth: selectedGranularity === "year" ? null : 0,
      periodDateRange: { from: "2026-01-01", to: "2025-12-31" },
    });
    expect(details.ledger).toBeUndefined();
    expect(details.reconciliation).toBeUndefined();
    expect(details.transaction("2026-01-01")).toBeUndefined();
  },
);
