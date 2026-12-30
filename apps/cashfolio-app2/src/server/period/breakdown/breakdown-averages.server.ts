import { prisma } from "../../../prisma.server";
import type { Money } from "../../../shared/money";
import { addUtcDays } from "../../../shared/date";
import { toUtcPlainDate } from "../../../shared/temporal-adapters";
import {
  loadEquityBookings,
  type EquityBooking,
} from "../../accounts/equity/bookings.server";
import { toNumericMoney } from "../../money-boundary";
import { checkResourceBudget } from "../../resource-context.server";
import { convertBookingValueToReference } from "../../valuation/reference-conversion.server";
import { resolvePeriodSelection } from "../period-selection";
import {
  averageWindows,
  calculateBreakdownAverages,
} from "./breakdown-averages";

type Request = { accountBookId: string; period: string };

async function readSnapshot({ accountBookId, period }: Request) {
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
      const { from, to, granularity } = resolvePeriodSelection({
        periodValue: period,
        firstBookingDate: book.startDate,
      });
      const report = {
        bookRevision: book.periodCacheRevision,
        referenceCurrency: book.referenceCurrency.toUpperCase(),
        periodDateRange: { from: from.toISOString(), to: to.toISOString() },
      };
      const windows = averageWindows(book.startDate, to, granularity);
      if (!windows) return { report, snapshot: null };

      const groups = await tx.accountGroup.findMany({
        where: { accountBookId },
        select: { id: true, name: true, parentGroupId: true },
      });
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
      const equityAccountById = new Map(
        categories.map((category) => [category.id, category]),
      );
      const equityAccountIds = categories.map((category) => category.id);
      const periods: EquityBooking[][] = [];
      // Fetch each prior cutoff separately so YTD never reads intervening months.
      for (const range of windows.ranges) {
        if (!categories.length) break;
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
        if (granularity === "month") {
          const months = Map.groupBy(bookings, (booking) =>
            toUtcPlainDate(booking.date).toPlainYearMonth().toString(),
          );
          periods.push(...months.values());
        } else {
          periods.push(bookings);
        }
      }
      return { report, snapshot: { groups, periods, windows } };
    },
    { isolationLevel: "RepeatableRead", timeout: 30_000 },
  );
}

export async function loadBreakdownAverages(request: Request) {
  const { report, snapshot } = await readSnapshot(request);
  if (!snapshot) return { ...report, averages: null };
  checkResourceBudget();
  const { groups, periods, windows } = snapshot;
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
