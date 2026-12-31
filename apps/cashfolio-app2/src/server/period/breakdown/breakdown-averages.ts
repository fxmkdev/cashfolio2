import type { ComparisonPeriod } from "../../../shared/reporting/comparison-calendar";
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
import type { ExplicitPeriodSelection } from "../../../shared/reporting/period";
import {
  comparisonPeriods,
  flowComparisonPeriods,
} from "../../../shared/reporting/comparison-periods";
import { addUtcDays } from "../../../shared/date";
import type { EquityBooking } from "../../accounts/equity/bookings.server";
import { processPeriodEquityBookingsFromBaseData } from "../overview/period-equity-bookings";
import { createPeriodOverviewEquityAggregation } from "../overview/period-overview-aggregation";
import { buildHistoryScopeTotals } from "../overview/period-overview-response";
import { activeRows } from "./category-activity";
import type { PeriodGroupNode } from "./period-breakdown-state";

export function comparisonWindows(periods: ComparisonPeriod[]) {
  if (!periods.length) return null;
  const ranges = periods.map(({ from, to }) => ({
    queryStart: new Date(from),
    queryEndExclusive: addUtcDays(new Date(to), 1),
  }));
  return { count: periods.length, ranges };
}

export function averageWindows(
  bookStart: Date,
  reportEnd: Date,
  granularity: ExplicitPeriodSelection["granularity"],
) {
  if (granularity !== "month") {
    const start = bookStart.toISOString().slice(0, 10);
    return comparisonWindows(
      flowComparisonPeriods(
        comparisonPeriods(reportEnd.toISOString(), granularity, start),
        start,
        "average",
      ),
    );
  }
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
    ranges: [
      {
        queryStart: fromUtcPlainDate(end.subtract({ months: count })),
        queryEndExclusive: fromUtcPlainDate(end),
      },
    ],
  };
}

type AverageInputs = {
  periods: EquityBooking[][];
  groups: PeriodGroupNode[];
  count: number;
  convert: Parameters<
    typeof processPeriodEquityBookingsFromBaseData
  >[0]["convertBookingToReference"];
};

function averageRows(
  bookings: EquityBooking[],
  groupById: Map<string, PeriodGroupNode>,
  amounts: Map<string, Money>,
  count: number,
) {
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
  return rows;
}

async function categoryAverages(
  side: "income" | "expense",
  groupById: Map<string, PeriodGroupNode>,
  { periods, count, convert }: AverageInputs,
) {
  const subtype = side === "income" ? "INCOME" : "EXPENSE";
  const bookings: EquityBooking[] = [];
  let total = toMoney(0);
  const amounts = new Map<string, Money>();
  let skipped = 0;
  // Empty periods still count in the divisor.
  for (const period of periods) {
    const equityBookings = period.filter(
      (booking) => booking.equityAccountSubtype === subtype,
    );
    if (!equityBookings.length) continue;
    for (const booking of equityBookings) bookings.push(booking);
    const equityAggregation = createPeriodOverviewEquityAggregation();
    const { skippedCount } = await processPeriodEquityBookingsFromBaseData({
      equityBookings,
      equityAggregation,
      explicitCounterparts: [],
      gainsLossesContributionByKey: new Map(),
      convertBookingToReference: convert,
    });
    skipped += skippedCount;
    // History rounds each period's category, group and total independently.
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
  return {
    total:
      skipped > 0 && skipped === bookings.length
        ? null
        : moneyDivide(total, count),
    rows: averageRows(bookings, groupById, amounts, count),
    skipped,
  };
}

export async function calculateBreakdownAverages(args: AverageInputs) {
  const groupById = new Map(args.groups.map((group) => [group.id, group]));
  return {
    income: await categoryAverages("income", groupById, args),
    expense: await categoryAverages("expense", groupById, args),
  };
}
