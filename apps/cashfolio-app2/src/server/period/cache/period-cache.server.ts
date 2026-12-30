import { isDeepStrictEqual } from "node:util";
import { parseMultiYearRequest } from "../../../shared/reporting/multi-year-period";
import { resolveSelections } from "../base-data/period-base-data-selections";
import type { PeriodBaseData } from "../base-data/period-base-data-types";
import { formatUtcDateKey } from "../../book-cache/context.server";
import { prisma } from "../../../prisma.server";
import {
  parseRollingPeriod,
  PERIOD_PRESET_LAST_MONTH,
  PERIOD_PRESET_MTD,
  PERIOD_PRESET_VALUES,
} from "../../../shared/reporting/period";
import { startOfUtcDay } from "../../../shared/date";
import { resolvePeriodSelection } from "../period-selection";

function isPresetPeriodValue(value: string): boolean {
  return (PERIOD_PRESET_VALUES as readonly string[]).includes(value);
}

function getExplicitPeriodCacheKey(periodValue: string, now: Date): string {
  const utcDay = formatUtcDateKey(now);
  const utcMonth = utcDay.slice(0, 7);
  if (parseRollingPeriod(periodValue)) {
    // Even an old link can move forward when the book's first month closes.
    return `${periodValue}:${utcMonth}`;
  }
  return periodValue === utcMonth || periodValue === utcDay.slice(0, 4)
    ? `${periodValue}:${utcDay}`
    : periodValue;
}

export function getPeriodInflightCacheKey(
  periodValue: string,
  now = new Date(),
): string {
  return isPresetPeriodValue(periodValue)
    ? `${periodValue}:${formatUtcDateKey(now)}`
    : getExplicitPeriodCacheKey(periodValue, now);
}

// Include the original request even when two spans shorten to identical dates.
function multiYearCacheKey(
  periodValue: string,
  selection: PeriodBaseData["selection"],
) {
  const { minPeriodDate, from, to } = selection;
  return [periodValue, ...[minPeriodDate, from, to].map(formatUtcDateKey)].join(
    ":",
  );
}

export async function resolveMultiYearCache(args: {
  accountBookId: string;
  periodValue: string;
  now: Date;
}) {
  const book = await prisma.accountBook.findUniqueOrThrow({
    where: { id: args.accountBookId },
    select: { startDate: true },
  });
  const [expected] = resolveSelections(
    [args.periodValue],
    startOfUtcDay(book.startDate),
    undefined,
    args.now,
  );
  return {
    key: multiYearCacheKey(args.periodValue, expected),
    matches(selection: PeriodBaseData["selection"]) {
      // Match the complete resolver output, including divisors and opening cutoffs.
      return isDeepStrictEqual(selection, expected);
    },
  };
}

export async function resolvePeriodCachePeriodKey(args: {
  accountBookId: string;
  periodValue: string;
  now?: Date;
}): Promise<string> {
  const now = args.now ?? new Date();
  if (parseMultiYearRequest(args.periodValue))
    return (await resolveMultiYearCache({ ...args, now })).key;
  if (!isPresetPeriodValue(args.periodValue)) {
    return getExplicitPeriodCacheKey(args.periodValue, now);
  }

  // Month presets are independent of the account-book start date.
  // Derive keys directly so cache hits avoid an extra DB read.
  if (
    args.periodValue === PERIOD_PRESET_MTD ||
    args.periodValue === PERIOD_PRESET_LAST_MONTH
  ) {
    const selection = resolvePeriodSelection({
      periodValue: args.periodValue,
      now,
    });

    return `${selection.granularity}:${formatUtcDateKey(selection.from)}:${formatUtcDateKey(selection.to)}`;
  }

  const accountBook = await prisma.accountBook.findUniqueOrThrow({
    where: { id: args.accountBookId },
    select: {
      startDate: true,
    },
  });

  const selection = resolvePeriodSelection({
    periodValue: args.periodValue,
    now,
    firstBookingDate: startOfUtcDay(accountBook.startDate),
  });

  return `${selection.granularity}:${formatUtcDateKey(selection.from)}:${formatUtcDateKey(selection.to)}`;
}
