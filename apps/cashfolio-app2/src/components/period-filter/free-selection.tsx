import {
  Button,
  Divider,
  Group,
  SegmentedControl,
  Stack,
  Text,
} from "@mantine/core";
import { MonthPicker, YearPicker } from "@mantine/dates";
import { IconChevronLeft } from "@tabler/icons-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Temporal } from "@/shared/temporal";
import { fromUtcPlainDate } from "@/shared/temporal-adapters";
import {
  calendarSpan,
  startOfUnit,
  type RangeUnit,
} from "@/shared/reporting/calendar-range";
import { useUserLocale } from "@/user-locale-context";
import {
  selectedUnits,
  selectionLabel,
  type CalendarSelection,
  type Selection,
} from "@/shared/reporting/period-selector-model";
import classes from "./period-filter-action.module.css";

type Props = {
  picker: CalendarSelection;
  choose: (value: string) => void;
  back: () => void;
  cancel: () => void;
};
export function FreeSelection({ picker, choose, back, cancel }: Props) {
  const { t } = useTranslation("calendar");
  const [unit, setUnit] = useState<RangeUnit>(picker.active?.unit ?? "months");
  return (
    <Stack gap="xs">
      <Button
        variant="subtle"
        size="sm"
        px="xs"
        w="fit-content"
        autoFocus
        onClick={back}
        leftSection={<IconChevronLeft size={16} />}
      >
        {t("quick")}
      </Button>
      <SegmentedControl
        aria-label={t("mode")}
        value={unit}
        onChange={setUnit}
        data={[
          { value: "months", label: t("months") },
          { value: "years", label: t("years") },
        ]}
      />
      <RangeGrid
        key={unit}
        unit={unit}
        picker={picker}
        choose={choose}
        cancel={cancel}
      />
    </Stack>
  );
}

function RangeGrid({
  unit,
  picker,
  choose,
  cancel,
}: Omit<Props, "back"> & { unit: RangeUnit }) {
  const { t } = useTranslation("calendar");
  const locale = useUserLocale();
  const monthly = unit === "months";
  const { active, min, max } = picker;
  const [draft, setDraft] = useState<Selection | null>(
    active?.unit === unit ? active : null,
  );
  const [anchor, setAnchor] = useState<Temporal.PlainDate | null>(null);
  const [preview, setPreview] = useState<Temporal.PlainDate | null>(null);
  const range =
    anchor && preview ? selectedUnits(unit, anchor, preview) : draft;
  const caption = range && picker.clamp(range);
  const span = range && calendarSpan(unit, range.from, range.to);
  const label = new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: monthly ? "long" : undefined,
    timeZone: "UTC",
  });
  function select(date: string) {
    const day = Temporal.PlainDate.from(date);
    setDraft(selectedUnits(unit, anchor ?? day, day));
    setAnchor(anchor ? null : day);
    setPreview(null);
  }
  function cell(date: string) {
    const day = Temporal.PlainDate.from(date);
    const first = span?.start.equals(day);
    const last = span?.end.subtract({ [unit]: 1 }).equals(day);
    const inside =
      !!span && date >= span.start.toString() && date < span.end.toString();
    return {
      "aria-label": label.format(fromUtcPlainDate(day)),
      "aria-pressed": inside,
      selected: first || last,
      firstInRange: first,
      lastInRange: last,
      inRange: inside && !first && !last,
      onPointerEnter: (e: React.PointerEvent<HTMLButtonElement>) => {
        if (anchor && e.pointerType === "mouse" && !e.currentTarget.disabled)
          setPreview(day);
      },
      onPointerLeave: () => setPreview(null),
    };
  }
  const initial = active?.to ?? max;
  const beforeFirstBooking = draft && !picker.canApply(draft);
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
  return (
    <>
      <Text size="sm" c="dimmed" px="xs">
        {monthly ? t("monthHint") : t("yearHint")}
      </Text>
      {monthly ? (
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
      )}
      <Divider />
      {beforeFirstBooking && (
        <Text size="sm" role="status" c="dimmed">
          {t("includeFirstBooking", {
            date: label.format(fromUtcPlainDate(picker.firstBooking)),
          })}
        </Text>
      )}
      <Group justify="space-between" gap="xs">
        <div aria-live="polite">
          {caption && span && (
            <>
              <Text size="sm" fw={600}>
                {selectionLabel(caption, locale)}
              </Text>
              <Text size="xs" c="dimmed">
                {monthly
                  ? t("monthCount", { count: span.count })
                  : t("reports:coveredYears", { count: span.count })}
              </Text>
            </>
          )}
        </div>
        <Group gap="xs">
          <Button variant="default" onClick={cancel}>
            {t("common:cancel")}
          </Button>
          <Button
            disabled={!draft || draft === active || !!beforeFirstBooking}
            onClick={() => draft && choose(picker.value(draft))}
          >
            {t("apply")}
          </Button>
        </Group>
      </Group>
    </>
  );
}
