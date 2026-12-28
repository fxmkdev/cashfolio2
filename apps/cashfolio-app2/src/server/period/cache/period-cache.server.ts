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

function getExplicitPeriodCacheKey(periodValue: string): string {
  const utcDay = formatUtcDateKey(new Date());
  const utcMonth = utcDay.slice(0, 7);
  if (parseRollingPeriod(periodValue)) {
    // Even an old link can move forward when the book's first month closes.
    return `${periodValue}:${utcMonth}`;
  }
  return periodValue === utcMonth || periodValue === utcDay.slice(0, 4)
    ? `${periodValue}:${utcDay}`
    : periodValue;
}

export function getPeriodInflightCacheKey(periodValue: string): string {
  return isPresetPeriodValue(periodValue)
    ? `${periodValue}:${formatUtcDateKey(new Date())}`
    : getExplicitPeriodCacheKey(periodValue);
}

export async function resolvePeriodCachePeriodKey(args: {
  accountBookId: string;
  periodValue: string;
}): Promise<string> {
  if (!isPresetPeriodValue(args.periodValue)) {
    return getExplicitPeriodCacheKey(args.periodValue);
  }

  // Month presets are independent of the account-book start date.
  // Derive keys directly so cache hits avoid an extra DB read.
  if (
    args.periodValue === PERIOD_PRESET_MTD ||
    args.periodValue === PERIOD_PRESET_LAST_MONTH
  ) {
    const selection = resolvePeriodSelection({
      periodValue: args.periodValue,
      now: new Date(),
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
    now: new Date(),
    firstBookingDate: startOfUtcDay(accountBook.startDate),
  });

  return `${selection.granularity}:${formatUtcDateKey(selection.from)}:${formatUtcDateKey(selection.to)}`;
}
