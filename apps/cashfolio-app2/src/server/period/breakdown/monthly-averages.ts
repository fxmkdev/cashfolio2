import {
  fromUtcPlainDate,
  toUtcPlainDate,
} from "../../../shared/temporal-adapters";
import {
  moneyAdd,
  moneyDivide,
  moneyRound2,
  toMoney,
  type Money,
} from "../../../shared/money";
import type { BreakdownNodeKind } from "../../../shared/reporting/breakdown-hierarchy";
import type { EquityBooking } from "../../accounts/equity/bookings.server";
import { processPeriodEquityBookingsFromBaseData } from "../overview/period-equity-bookings";
import { createPeriodOverviewEquityAggregation } from "../overview/period-overview-aggregation";
import { buildHistoryScopeTotals } from "../overview/period-overview-response";
import type {
  BreakdownHierarchyAccumulatorItem,
  PeriodGroupNode,
} from "./period-breakdown-state";

export function averageWindow(bookStart: Date, reportEnd: Date) {
  const opening = toUtcPlainDate(bookStart);
  const first =
    opening.day === 1 ? opening : opening.with({ day: 1 }).add({ months: 1 });
  const end = toUtcPlainDate(reportEnd).add({ days: 1 }).with({ day: 1 });
  const count = Math.min(
    12,
    first.until(end, { largestUnit: "months" }).months,
  );
  if (count <= 0) return null;
  return {
    count,
    queryStart: fromUtcPlainDate(end.subtract({ months: count })),
    queryEndExclusive: fromUtcPlainDate(end),
  };
}

function monthlyTotals(groupById: Map<string, PeriodGroupNode>) {
  let total = toMoney(0);
  const rows = new Map<
    string,
    {
      id: string;
      name: string;
      kind: BreakdownNodeKind;
      parentId: string | undefined;
      amount: Money;
    }
  >();
  return {
    add(
      accounts: Map<string, BreakdownHierarchyAccumulatorItem>,
      amount: Money,
    ) {
      // History rounds each month's category, group and total independently.
      total = moneyAdd(total, moneyRound2(amount));
      for (const [id, value] of Object.entries(
        buildHistoryScopeTotals(accounts, groupById),
      )) {
        const row = rows.get(id);
        if (row) {
          row.amount = moneyAdd(row.amount, value);
          continue;
        }
        const source = id.startsWith("group:")
          ? groupById.get(id.slice("group:".length))
          : accounts.get(id.slice("account:".length));
        if (!source)
          throw new Error("Missing category or group for monthly average.");
        const parent =
          "parentGroupId" in source ? source.parentGroupId : source.groupId;
        rows.set(id, {
          id,
          name: "name" in source ? source.name : source.accountName,
          kind: "name" in source ? "group" : "account",
          parentId: parent ? `group:${parent}` : undefined,
          amount: value,
        });
      }
    },
    average(count: number) {
      return {
        total: moneyDivide(total, count),
        rows: Array.from(rows.values(), ({ amount, ...row }) => ({
          ...row,
          average: moneyDivide(amount, count),
        })).sort(
          (a, b) =>
            b.average.comparedTo(a.average) ||
            a.name.localeCompare(b.name, "en") ||
            a.id.localeCompare(b.id),
        ),
      };
    },
  };
}

export async function calculateBreakdownAverages(args: {
  bookings: EquityBooking[];
  groups: PeriodGroupNode[];
  count: number;
  convert: Parameters<
    typeof processPeriodEquityBookingsFromBaseData
  >[0]["convertBookingToReference"];
}) {
  const groupById = new Map(args.groups.map((group) => [group.id, group]));
  const income = monthlyTotals(groupById);
  const expense = monthlyTotals(groupById);
  let skipped = 0;
  // Only convert months with bookings. Empty months still count in the divisor.
  const months = Map.groupBy(args.bookings, (booking) =>
    toUtcPlainDate(booking.date).toPlainYearMonth().toString(),
  );
  for (const equityBookings of months.values()) {
    const equityAggregation = createPeriodOverviewEquityAggregation();
    const { skippedCount } = await processPeriodEquityBookingsFromBaseData({
      equityBookings,
      equityAggregation,
      explicitCounterparts: [],
      gainsLossesContributionByKey: new Map(),
      convertBookingToReference: args.convert,
    });
    skipped += skippedCount;
    income.add(
      equityAggregation.incomeAmountByAccountId,
      equityAggregation.income,
    );
    expense.add(
      equityAggregation.expenseAmountByAccountId,
      equityAggregation.expenses,
    );
  }
  return {
    income: income.average(args.count),
    expense: expense.average(args.count),
    skipped,
  };
}
