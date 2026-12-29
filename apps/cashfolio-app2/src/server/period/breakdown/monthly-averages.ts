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
import type { EquityBooking } from "../../accounts/equity/bookings.server";
import { processPeriodEquityBookingsFromBaseData } from "../overview/period-equity-bookings";
import { createPeriodOverviewEquityAggregation } from "../overview/period-overview-aggregation";
import { buildHistoryScopeTotals } from "../overview/period-overview-response";
import { activeRows } from "./category-activity";
import type { PeriodGroupNode } from "./period-breakdown-state";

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

type AverageInputs = {
  bookings: EquityBooking[];
  groups: PeriodGroupNode[];
  count: number;
  convert: Parameters<
    typeof processPeriodEquityBookingsFromBaseData
  >[0]["convertBookingToReference"];
};

async function categoryAverages(
  bookings: EquityBooking[],
  side: "income" | "expense",
  groupById: Map<string, PeriodGroupNode>,
  { count, convert }: AverageInputs,
) {
  let total = toMoney(0);
  const amounts = new Map<string, Money>();
  let skipped = 0;
  // Empty months still count in the divisor.
  const months = Map.groupBy(bookings, (booking) =>
    toUtcPlainDate(booking.date).toPlainYearMonth().toString(),
  );
  for (const equityBookings of months.values()) {
    const equityAggregation = createPeriodOverviewEquityAggregation();
    const { skippedCount } = await processPeriodEquityBookingsFromBaseData({
      equityBookings,
      equityAggregation,
      explicitCounterparts: [],
      gainsLossesContributionByKey: new Map(),
      convertBookingToReference: convert,
    });
    skipped += skippedCount;
    // History rounds each month's category, group and total independently.
    total = moneyAdd(
      total,
      moneyRound2(
        side === "income"
          ? equityAggregation.income
          : equityAggregation.expenses,
      ),
    );
    const accounts =
      side === "income"
        ? equityAggregation.incomeAmountByAccountId
        : equityAggregation.expenseAmountByAccountId;
    for (const [id, value] of Object.entries(
      buildHistoryScopeTotals(accounts, groupById),
    )) {
      amounts.set(id, moneyAdd(amounts.get(id) ?? 0, value));
    }
  }
  const rows = Array.from(activeRows(bookings, groupById), (row) => {
    const amount = amounts.get(row.id);
    return {
      ...row,
      average: amount === undefined ? null : moneyDivide(amount, count),
    };
  });
  rows.sort((a, b) => {
    if (a.average === null && b.average !== null) return 1;
    if (b.average === null && a.average !== null) return -1;
    return (
      a.average?.comparedTo(b.average ?? 0) ||
      a.name.localeCompare(b.name, "en") ||
      a.id.localeCompare(b.id)
    );
  });
  return {
    total:
      skipped > 0 && skipped === bookings.length
        ? null
        : moneyDivide(total, count),
    rows,
    skipped,
  };
}

export async function calculateBreakdownAverages(args: AverageInputs) {
  const groupById = new Map(args.groups.map((group) => [group.id, group]));
  const sides = Map.groupBy(
    args.bookings,
    (booking) => booking.equityAccountSubtype,
  );
  return {
    income: await categoryAverages(
      sides.get("INCOME") ?? [],
      "income",
      groupById,
      args,
    ),
    expense: await categoryAverages(
      sides.get("EXPENSE") ?? [],
      "expense",
      groupById,
      args,
    ),
  };
}
