import { REPORT_HISTORY_YEARS } from "../../../../shared/reporting/history-window-policy";
import { expect } from "vitest";
import { FUND_PAGE_SIZE } from "../../../../shared/reporting/flow-of-funds";
import { toMoney } from "../../../../shared/money";
import { getPeriodOverview, getFundTransactions } from "../../../period";
import { getPeriodHistory } from "../../history/period-history";
import { getLedgerPageData } from "../../../ledger";
import { getTransactionsData } from "../../../transactions-data";
import { getPeriodGainLossReconciliationPageData } from "../../reconciliation/period-gain-loss-reconciliation";
import { fundRevision } from "../../flow-of-funds/contributions";
import { compare } from "./measure";
import type { Expected } from "./fixtures";

function overview(e: Expected) {
  const { period, accountBookId } = e;
  return compare(
    e,
    "overview",
    () => getPeriodOverview({ data: { accountBookId, period } }),
    (r) => {
      expect(r.periodDateRange).toEqual(e.range);
      expect(r.bookRevision).toBe(e.revision);
      if (e.lifetime)
        expect(r.multiYear).toEqual({
          lifetime: e.lifetime,
          pin: e.pin,
          yearCount: e.years,
          partialYears: e.lifetime === "all-time",
          monthCount: e.lifetime === "all-time" ? 0 : e.years * 12,
        });
      else if (e.years > 1)
        expect(r.multiYear).toEqual({
          requestedYears: e.years,
          yearCount: e.years,
          monthCount: e.years * 12,
        });
      expect(r.bookingsCount).toBe(e.equity);
      expect(r.skippedBookingsCount).toBe(0);
      expect(r.stats.income).toBeCloseTo(e.totals.income, 5);
      expect(r.stats.expenses).toBe(e.totals.expenses);
      expect(
        r.historyScopeTotals?.expenses[`account:${e.groceries[0].account.id}`],
      ).toBe(e.totals.groceries);
      expect(r.stats.endOfPeriodNetWorth).toBe(e.closing);
      expect(r.flowOfFunds.all.opening).toBe(e.opening);
      expect(r.flowOfFunds.all.closing).toBe(e.closing);
    },
  );
}

function history(e: Expected, scoped: boolean) {
  const expenseScope = scoped
    ? `account:${e.groceries[0].account.id}`
    : "total";
  const data = {
    accountBookId: e.accountBookId,
    annualReport: true,
    overviewRevision: e.revision,
    ...(e.lifetime && { lifetimePeriod: e.pin }),
    granularity: "year",

    expenseScope,
    scopedMetric: scoped ? "expenses" : undefined,
  };
  return compare(
    e,
    scoped ? "scoped" : "annual",
    async () => {
      const pages = [];
      let before = String(Number(e.points.at(-1)!.year) + 1);
      for (let remaining = e.years; remaining > 0;) {
        const pageSize = Math.min(remaining, REPORT_HISTORY_YEARS);
        const page = await getPeriodHistory({
          data: { ...data, before, pageSize },
        });
        expect(page.points).toHaveLength(pageSize);
        expect(page.revision).toBe(e.revision);
        expect(page.referenceCurrency).toBe("CHF");
        expect(page.scopeSelection.expenses).toBe(expenseScope);
        expect(page.openingBalancePoint).toBeNull();
        pages.push(page);
        remaining -= pageSize;
        if (e.lifetime)
          expect(page.nextBefore).toBe(
            remaining ? e.points[remaining].year : undefined,
          );
        if (!page.nextBefore) break;
        before = page.nextBefore;
      }
      return {
        ...pages[0],
        points: pages.reverse().flatMap((page) => page.points),
      };
    },
    (r) => {
      expect(r.revision).toBe(e.revision);
      expect(r.referenceCurrency).toBe("CHF");
      expect(r.scopeSelection.expenses).toBe(expenseScope);
      expect(r.openingBalancePoint).toBeNull();
      expect(r.points).toHaveLength(e.years);
      for (const [i, point] of r.points.entries()) {
        const expected = e.points[i];
        expect(point.periodValue).toBe(expected.year);
        expect(point.periodEndDate).toBe(expected.end + "T00:00:00.000Z");
        if (e.lifetime) expect(point.periodStartDate).toBe(expected.start);
        expect(point.incomplete?.balances).toBeFalsy();
        expect(point.incomplete?.flows).toBeFalsy();
        expect(point.income).toBeCloseTo(expected.income, 5);
        expect(point.expenses).toBe(
          scoped ? expected.groceries : expected.expenses,
        );
        expect(point.netWorth).toBe(expected.netWorth);
      }
    },
  );
}

function ledger(e: Expected) {
  const data = {
    accountBookId: e.accountBookId,
    period: e.pin,
    accountId: e.groceries[0].account.id,
  };
  return compare(
    e,
    "ledger",
    () => getLedgerPageData({ data }),
    (r) => {
      const actual = r.rows.filter((b) => !b.isVirtualCarryOver);
      expect(actual.map((b) => [b.id, b.bookingValue]).sort()).toEqual(
        e.groceries.map((b) => [b.id, b.value.toNumber()]).sort(),
      );
    },
  );
}

function gain(e: Expected) {
  const data = {
    accountBookId: e.accountBookId,
    period: e.pin,
    accountId: e.shares[0].account.id,
  };
  return compare(
    e,
    "gain",
    () => getPeriodGainLossReconciliationPageData({ data }),
    (r) => {
      const detail = r.reconciliation!;
      expect(detail.periodDateRange).toEqual(e.range);
      expect(detail.diagnostics.skippedCount).toBe(0);
      expect(detail.realizedEvents.map((b) => b.bookingId).sort()).toEqual(
        e.shares.map((b) => b.id).sort(),
      );
      expect(
        detail.unrealizedOpenLots
          .reduce((total, b) => total.plus(b.quantity), toMoney(0))
          .toNumber(),
      ).toBe(e.closingShares);
    },
  );
}

function transactions(e: Expected) {
  const data = { accountBookId: e.accountBookId, period: e.pin };
  return compare(
    e,
    "transactions",
    () => getTransactionsData({ data }),
    (r) => {
      expect(r.rows.map((t) => t.transactionId).sort()).toEqual(
        [...e.transactionIds].sort(),
      );
      const actual = r.rows.flatMap((t) =>
        t.bookings.map((b) => [t.transactionId, b.id, b.bookingValue]),
      );
      expect(actual.sort()).toEqual(
        e.postings
          .map((b) => [b.transactionId, b.id, b.value.toNumber()])
          .sort(),
      );
    },
  );
}

async function fund(e: Expected) {
  const expected = e.repairs.toSorted((a, b) => b.day.localeCompare(a.day));
  const query = {
    accountBookId: e.accountBookId,
    period: e.pin,
    scope: "all",
    kind: "source",
    accountId: expected[0].account.id,
    revision: fundRevision(e.revision, e.range),
  } as const;
  for (let page = 0; page * FUND_PAGE_SIZE < expected.length; page++) {
    const offset = page * FUND_PAGE_SIZE;
    const slice = expected.slice(offset, offset + FUND_PAGE_SIZE);
    await compare(
      e,
      "fund",
      () => getFundTransactions({ data: { ...query, page } }),
      (r) => {
        expect(r.total).toBe(expected.length);
        expect(r.rows.map((b) => [b.id, b.amount])).toEqual(
          slice.map((b) => [b.transactionId, b.value.neg().toNumber()]),
        );
      },
      page,
    );
  }
}

export const readers = {
  overview,
  annual: (e: Expected) => history(e, false),
  scoped: (e: Expected) => history(e, true),
  ledger,
  gain,
  transactions,
  fund,
};
