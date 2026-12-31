import { MonthPicker, YearPicker } from "@mantine/dates";
import { useTranslation } from "react-i18next";
import { Temporal } from "@/shared/temporal";
import { fromUtcPlainDate } from "@/shared/temporal-adapters";
import {
  type calendarSpan,
  startOfUnit,
  type RangeUnit,
} from "@/shared/reporting/calendar-range";
import { useUserLocale } from "@/user-locale-context";
import classes from "./period-filter-action.module.css";

type Day = Temporal.PlainDate;
export function CalendarGrid({
  unit,
  min,
  max,
  initial,
  span,
  latestStart,
  onSelect: select,
  onPreview,
}: {
  unit: RangeUnit;
  min: Day;
  max: Day;
  initial: Day;
  span?: ReturnType<typeof calendarSpan> | null;
  latestStart?: Day;
  onSelect: (date: string) => void;
  onPreview?: (date: Day | null) => void;
}) {
  const { t } = useTranslation("calendar");
  const locale = useUserLocale();
  const monthly = unit === "months";
  const label = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: monthly ? "long" : undefined,
    timeZone: "UTC",
  });
  function cell(date: string) {
    const day = Temporal.PlainDate.from(date);
    const first = span?.start.equals(day);
    const last = span?.end.subtract({ [unit]: 1 }).equals(day);
    const inside =
      !!span && date >= span.start.toString() && date < span.end.toString();
    return {
      "aria-label": label.format(fromUtcPlainDate(day)),
      "aria-pressed": inside,
      ...(latestStart && date > latestStart.toString() && { disabled: true }),
      selected: first || last,
      firstInRange: first,
      lastInRange: last,
      inRange: inside && !first && !last,
      onPointerEnter: (e: React.PointerEvent<HTMLButtonElement>) => {
        if (e.pointerType === "mouse" && !e.currentTarget.disabled)
          onPreview?.(day);
      },
      onPointerLeave: () => onPreview?.(null),
    };
  }
  const firstYear = Math.max(
    min.year,
    Math.min(max.year - 1, initial.year - 1),
  );
  const bounds = {
    minDate: startOfUnit(min, unit).toString(),
    maxDate: max.toString(),
    fullWidth: true,
    withCellSpacing: false,
    value: null,
  };
  return monthly ? (
    <MonthPicker
      {...bounds}
      data-testid="period-month-picker"
      classNames={{
        levelsGroup: classes.years,
        monthsListControl: classes.month,
      }}
      numberOfColumns={min.year === max.year ? 1 : 2}
      columnsToScroll={1}
      maxLevel="year"
      defaultDate={String(firstYear) + "-01-01"}
      previousLabel={t("previousYear")}
      nextLabel={t("nextYear")}
      onMonthSelect={select}
      getMonthControlProps={cell}
    />
  ) : (
    <YearPicker
      {...bounds}
      data-testid="period-year-picker"
      defaultDate={initial.toString()}
      getYearControlProps={cell}
      previousLabel={t("previousDecade")}
      nextLabel={t("nextDecade")}
      onYearSelect={select}
    />
  );
}
