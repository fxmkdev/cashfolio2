import type { PeriodHistoryPoint } from "@/server/period-history";
import {
  isAreaHistoryMetric,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import type { UserLocale } from "@/user-locale";
import type { HistoryViewSelection } from "@/shared/reporting/history-scope";
import type { HistoryAccountDrillTarget } from "@/shared/reporting/history-account-drilldown";
import { rangeValue } from "@/shared/reporting/calendar-range";
import { lifetimePin } from "@/shared/reporting/lifetime-period";
import {
  parseExplicitPeriodSelection,
  getExplicitPeriodDateRange,
} from "@/shared/reporting/period";
import { Temporal } from "@/shared/temporal";
import { toUtcPlainDate } from "@/shared/temporal-adapters";

export type HistoryReturn = {
  view: HistoryViewSelection;
  yearly: boolean;
  period: string;
  offset: number;
};

export type HistoryNavigation = {
  restoreKey?: string;
  restore?: HistoryReturn;
  open: (source: HistoryReturn, target?: HistoryAccountDrillTarget) => void;
};

type Coverage = {
  periodDateRange: { from: string; to: string };
  minBookingDate: string;
};

export function historyPointChoices(
  points: PeriodHistoryPoint[],
  overview: Coverage,
  metric: HistoryMetric,
  locale: UserLocale,
) {
  const dates = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "numeric",
    day: "numeric",
    timeZone: "UTC",
  });
  const kind = isAreaHistoryMetric(metric) ? "balances" : "flows";
  return points.flatMap((point) => {
    // Annual evidence is sparse. An absent key means this metric is fully
    // valued, even if another flow or balance is incomplete.
    const issue = point.valuation
      ? point.valuation[metric]
      : point.incomplete?.[kind]
        ? ("partial" as const)
        : undefined;
    if (issue === "unavailable") return [];
    const range = historyPointPeriod(point, overview);
    if (!range) return [];
    const end = new Date(range.to);
    return [
      {
        ...range,
        value: point.periodValue,
        label: dates.formatRange(new Date(range.from), end),
        close: dates.format(end),
        amount: point[metric],
        issue,
      },
    ];
  });
}

export type HistoryChoice = ReturnType<typeof historyPointChoices>[number];

// The label and periodValue can both describe a whole year even for YTD.
// Earlier months in a single-month report also predate the report itself.
export function historyPointPeriod(
  point: Pick<
    PeriodHistoryPoint,
    "periodValue" | "periodStartDate" | "periodEndDate"
  >,
  overview: Coverage,
) {
  const selection = parseExplicitPeriodSelection(point.periodValue);
  const opening = overview.minBookingDate.slice(0, 10);
  const to = point.periodEndDate.slice(0, 10);
  const start = point.periodStartDate?.slice(0, 10);
  let from: string;
  let period: string;
  if (selection && selection.granularity !== "multi-year") {
    const range = getExplicitPeriodDateRange(selection);
    const first = range.from.toISOString().slice(0, 10);
    const last = toUtcPlainDate(range.toExclusive)
      .subtract({ days: 1 })
      .toString();
    from = start ?? first;
    if (from < opening) from = opening;
    if (from < first || to > last || from > to) return;
    period =
      from === first && to === last
        ? selection.value
        : rangeValue(
            selection.granularity === "year" ? "years" : "months",
            Temporal.PlainDate.from(from),
            Temporal.PlainDate.from(to),
          );
  } else {
    // Lifetime History extends before the first supported calendar year.
    if (
      !start ||
      start >= "1000-01-01" ||
      start < opening ||
      start > to ||
      point.periodValue !== start.slice(0, 4)
    )
      return;
    from = start;
    period = lifetimePin("all-time", from, to);
  }
  const reportStart = overview.periodDateRange.from.slice(0, 10);
  return {
    from,
    to,
    period,
    current:
      from === (opening > reportStart ? opening : reportStart) &&
      to === overview.periodDateRange.to.slice(0, 10),
  };
}
