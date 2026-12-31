import {
  comparisonPeriods,
  flowComparisonPeriods,
} from "../../../shared/reporting/comparison-periods";
import {
  comparisonRange,
  type FlowComparisonMode,
  type ComparisonPeriod,
} from "../../../shared/reporting/comparison-calendar";
import { prisma } from "../../../prisma.server";
import type { Money } from "../../../shared/money";
import { addUtcDays } from "../../../shared/date";
import { toUtcPlainDate } from "../../../shared/temporal-adapters";
import {
  loadEquityBookings,
  type EquityBooking,
} from "../../accounts/equity/bookings.server";
import type { BookReadClient } from "../../book-read-client";
import { toNumericMoney } from "../../money-boundary";
import { checkResourceBudget } from "../../resource-context.server";
import { convertBookingValueToReference } from "../../valuation/reference-conversion.server";
import { resolvePeriodSelection } from "../period-selection";
import {
  averageWindows,
  comparisonWindows,
  calculateBreakdownAverages,
} from "./breakdown-averages";

type Request = {
  accountBookId: string;
  period: string;
  mode?: FlowComparisonMode;
};

async function loadBookingRanges(
  tx: Pick<BookReadClient, "account" | "booking">,
  accountBookId: string,
  ranges: NonNullable<ReturnType<typeof averageWindows>>["ranges"],
) {
  const categories = await tx.account.findMany({
    where: {
      accountBookId,
      type: "EQUITY",
      equityAccountSubtype: { in: ["INCOME", "EXPENSE"] },
    },
    select: {
      id: true,
      name: true,
      groupId: true,
      equityAccountSubtype: true,
    },
  });
  if (!categories.length) return [];
  const equityAccountById = new Map(
    categories.map((category) => [category.id, category]),
  );
  const equityAccountIds = categories.map((category) => category.id);
  const batches: EquityBooking[][] = [];
  // Fetch each prior cutoff separately so YTD never reads intervening months.
  for (const range of ranges) {
    checkResourceBudget();
    const bookings = await loadEquityBookings(
      {
        accountBookId,
        ...range,
        includeDescriptions: false,
        equityAccountById,
        equityAccountIds,
      },
      tx,
    );
    batches.push(bookings);
  }
  return batches;
}

function monthlyBatches(
  bookings: EquityBooking[],
  periods?: ComparisonPeriod[],
) {
  // Partial months leave gaps in the single read. Exclude them before conversion.
  const buckets = Map.groupBy(bookings, ({ date }) => {
    const day = toUtcPlainDate(date).toString();
    return periods
      ? periods.find(({ from, to }) => from <= day && day <= to)?.periodValue
      : day.slice(0, 7);
  });
  buckets.delete(undefined);
  return Array.from(buckets.values());
}

async function readSnapshot({ accountBookId, period, mode }: Request) {
  checkResourceBudget();
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET TRANSACTION READ ONLY`;
      const book = await tx.accountBook.findUniqueOrThrow({
        where: { id: accountBookId },
        select: {
          startDate: true,
          referenceCurrency: true,
          periodCacheRevision: true,
        },
      });
      const { from, to, granularity, multiYear } = resolvePeriodSelection({
        periodValue: period,
        firstBookingDate: book.startDate,
      });
      const start = book.startDate.toISOString();
      const periods = mode
        ? flowComparisonPeriods(
            comparisonPeriods(
              to.toISOString(),
              granularity,
              start,
              undefined,
              comparisonRange(multiYear, from.toISOString()),
              mode,
            ),
            start,
            mode,
          )
        : undefined;
      const report = {
        ...(mode && { mode, periods }),
        bookRevision: book.periodCacheRevision,
        referenceCurrency: book.referenceCurrency.toUpperCase(),
        periodDateRange: { from: from.toISOString(), to: to.toISOString() },
      };
      if (granularity === "multi-year" && !periods?.length)
        return { report, snapshot: null };
      const windows = periods
        ? comparisonWindows(periods)
        : granularity === "multi-year"
          ? null
          : averageWindows(book.startDate, to, granularity);
      if (!windows) return { report, snapshot: null };

      const groups = await tx.accountGroup.findMany({
        where: { accountBookId },
        select: { id: true, name: true, parentGroupId: true },
      });
      const batches = await loadBookingRanges(
        tx,
        accountBookId,
        granularity === "month"
          ? [
              {
                queryStart: windows.ranges[0].queryStart,
                queryEndExclusive:
                  windows.ranges[windows.ranges.length - 1].queryEndExclusive,
              },
            ]
          : windows.ranges,
      );
      return { report, snapshot: { groups, batches, windows, granularity } };
    },
    { isolationLevel: "RepeatableRead", timeout: 30_000 },
  );
}

export async function loadBreakdownAverages(request: Request) {
  const { report, snapshot } = await readSnapshot(request);
  if (!snapshot) return { ...report, averages: null };
  checkResourceBudget();
  const { groups, batches, windows, granularity } = snapshot;
  // Monthly reports read a single contiguous range. Group it after the snapshot closes.
  const periods =
    granularity === "month"
      ? monthlyBatches(batches[0] ?? [], report.periods)
      : batches;
  const exchangeRateByKey = new Map<string, Promise<Money | null>>();
  const result = await calculateBreakdownAverages({
    groups,
    periods,
    count: windows.count,
    convert: (booking) =>
      convertBookingValueToReference({
        ...booking,
        referenceCurrency: report.referenceCurrency,
        exchangeRateByKey,
      }),
  });
  return {
    ...report,
    averages: {
      count: windows.count,
      ranges: windows.ranges.map(({ queryStart, queryEndExclusive }) => ({
        from: queryStart.toISOString(),
        to: addUtcDays(queryEndExclusive, -1).toISOString(),
      })),
      ...toNumericMoney(result),
    },
  };
}
