import { prisma } from "../../../prisma.server";
import type { Money } from "../../../shared/money";
import { addUtcDays } from "../../../shared/date";
import { loadEquityBookings } from "../../accounts/equity/bookings.server";
import { toNumericMoney } from "../../money-boundary";
import { checkResourceBudget } from "../../resource-context.server";
import { convertBookingValueToReference } from "../../valuation/reference-conversion.server";
import { resolvePeriodSelection } from "../period-selection";
import { averageWindow, calculateBreakdownAverages } from "./monthly-averages";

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
      const { from, to } = resolvePeriodSelection({
        periodValue: period,
        firstBookingDate: book.startDate,
      });
      const report = {
        bookRevision: book.periodCacheRevision,
        referenceCurrency: book.referenceCurrency.toUpperCase(),
        periodDateRange: { from: from.toISOString(), to: to.toISOString() },
      };
      const window = averageWindow(book.startDate, to);
      if (!window) return { report, snapshot: null };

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
      const bookings = categories.length
        ? await loadEquityBookings(
            {
              accountBookId,
              queryStart: window.queryStart,
              queryEndExclusive: window.queryEndExclusive,
              includeDescriptions: false,
              equityAccountById: new Map(
                categories.map((category) => [category.id, category]),
              ),
              equityAccountIds: categories.map((category) => category.id),
            },
            tx,
          )
        : [];
      return { report, snapshot: { groups, bookings, window } };
    },
    { isolationLevel: "RepeatableRead", timeout: 30_000 },
  );
}

export async function loadBreakdownAverages(request: Request) {
  const { report, snapshot } = await readSnapshot(request);
  if (!snapshot) return { ...report, averages: null };
  checkResourceBudget();
  const { groups, bookings, window } = snapshot;
  const exchangeRateByKey = new Map<string, Promise<Money | null>>();
  const result = await calculateBreakdownAverages({
    groups,
    bookings,
    count: window.count,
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
      count: window.count,
      from: window.queryStart.toISOString(),
      to: addUtcDays(window.queryEndExclusive, -1).toISOString(),
      ...toNumericMoney(result),
    },
  };
}
