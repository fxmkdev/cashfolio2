import type { TFunction } from "i18next";
import {
  parseCalendarRange,
  rangeLabel,
} from "@/shared/reporting/calendar-range";
import { fromUtcPlainDate } from "@/shared/temporal-adapters";
import {
  comparisonCalendar,
  comparisonRange,
  isChosenComparison,
  type ComparisonMode,
} from "@/shared/reporting/comparison-calendar";
import { priorWindows } from "../-history/yearly-history";

export function comparisonLabel(
  mode: ComparisonMode,
  t: TFunction<string>,
  locale: string,
) {
  switch (mode) {
    case "previous":
      return t("calendar:previousPeriod");
    case "average":
      return t("reports:historicalAverage");
    case "off":
      return t("reports:comparisonOff");
    case "lastYear":
      return t("reports:samePeriodLastYear");
  }
  const range = parseCalendarRange(mode)!;
  return rangeLabel(
    range.rangeUnit,
    fromUtcPlainDate(range.from),
    fromUtcPlainDate(range.to),
    locale,
  );
}

export function comparisonOptions(
  overview: Parameters<typeof priorWindows>[0],
  requested: ComparisonMode,
  allowExtras: boolean,
) {
  const {
    periodDateRange: { from, to },
    selectedGranularity,
    minBookingDate,
    multiYear,
  } = overview;
  const hasDays = from <= to;
  const allowAverage = hasDays && !multiYear && allowExtras;
  const calendar = hasDays
    ? comparisonCalendar(
        to,
        selectedGranularity,
        minBookingDate,
        comparisonRange(multiYear, from),
      )
    : undefined;
  const previous = hasDays ? priorWindows(overview, 1).at(-1) : undefined;
  const lastYear = calendar?.resolve("lastYear");
  const duplicate =
    !!lastYear &&
    lastYear.from === previous?.from &&
    lastYear.to === previous.to;
  const allowPrevious = hasDays && (!multiYear || !!previous);
  const available = isChosenComparison(requested)
    ? calendar?.resolve(requested)
    : requested === "previous"
      ? allowPrevious
      : allowAverage;
  const mode = available ? requested : "off";
  return {
    calendar,
    mode,
    manual: isChosenComparison(mode) && mode !== "lastYear" ? mode : undefined,
    previous,
    lastYear,
    allowAverage,
    showPrevious: allowPrevious && (!duplicate || mode !== "lastYear"),
    showLastYear: !!lastYear && (!duplicate || mode === "lastYear"),
    visible: allowPrevious || allowAverage || !!calendar,
  };
}

export type ComparisonOptions = ReturnType<typeof comparisonOptions>;
