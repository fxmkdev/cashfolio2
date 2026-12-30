import { Badge, Button, Group, Text } from "@mantine/core";
import { MonthPicker } from "@mantine/dates";
import { useMediaQuery } from "@mantine/hooks";
import { IconArrowLeft, IconArrowRight } from "@tabler/icons-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { addUtcDays } from "@/shared/date";
import {
  formatRollingPeriodLabel,
  getExplicitPeriodDateRange,
  rollingPeriod,
} from "@/shared/reporting/period";
import { Temporal } from "@/shared/temporal";
import { toLocalPlainDate, toUtcPlainDate } from "@/shared/temporal-adapters";
import { useUserLocale } from "@/user-locale-context";
import classes from "./period-filter-action.module.css";

type RollingMonthPickerProps = {
  value: string | null;
  defaultValue: string;
  bookStart: Date | null;
  minDate: Date;
  maxDate: Date;
  onChange: (value: string) => void;
  onCancel: () => void;
};

export function RollingMonthPicker({
  value,
  defaultValue,
  bookStart,
  minDate,
  maxDate,
  onChange,
  onCancel,
}: RollingMonthPickerProps) {
  const locale = useUserLocale();
  const { t } = useTranslation("calendar");
  const coarsePointer = useMediaQuery("(pointer: coarse)");
  const touch = useRef(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // Browsing and previewing are independent so the grids never move under the pointer.
  const initialEnd = value ?? defaultValue;
  const [firstYear, setFirstYear] = useState(
    () => Temporal.PlainDate.from(initialEnd).year - 1,
  );
  const end = preview ?? draft ?? initialEnd;
  const { year, month } = Temporal.PlainDate.from(end);
  const { from, toExclusive } = getExplicitPeriodDateRange(
    rollingPeriod(year, month - 1),
    bookStart,
  );
  const start = toUtcPlainDate(from).with({ day: 1 });
  const first = start.toString();
  const monthLabel = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <>
      <RollingRangeCaption
        selected={end === value}
        startsEarlier={start.year < firstYear}
        endsLater={year > firstYear + 1}
        label={formatRollingPeriodLabel(
          from,
          addUtcDays(toExclusive, -1),
          locale,
        )}
      />
      <MonthPicker
        data-testid="period-month-picker"
        fullWidth
        classNames={{
          levelsGroup: classes.years,
          monthsListControl: classes.month,
        }}
        numberOfColumns={2}
        columnsToScroll={1}
        maxLevel="year"
        withCellSpacing={false}
        date={`${firstYear}-01-01`}
        onDateChange={(date) => {
          // Mantine's keyboard shortcuts can jump beyond the navigation buttons.
          const nextYear = Temporal.PlainDate.from(date).year;
          if (
            nextYear >= toLocalPlainDate(minDate).year &&
            nextYear < toLocalPlainDate(maxDate).year
          ) {
            setFirstYear(nextYear);
          }
        }}
        minDate={minDate}
        maxDate={maxDate}
        value={value}
        onPointerDownCapture={(event) => {
          touch.current = event.pointerType === "touch";
        }}
        onKeyDownCapture={() => {
          touch.current = false;
        }}
        onMonthSelect={(date) => {
          if (touch.current) {
            setPreview(null);
            setDraft(date);
          } else {
            onChange(date);
          }
        }}
        getMonthControlProps={(date) => ({
          "aria-label": monthLabel.format(new Date(date)),
          "aria-pressed": date === (draft ?? value),
          selected: date === first || date === end,
          firstInRange: date === first,
          lastInRange: date === end,
          inRange: first < date && date < end,
          onPointerEnter: (event) => {
            if (event.pointerType === "mouse" && !event.currentTarget.disabled)
              setPreview(date);
          },
          onPointerLeave: () => setPreview(null),
          onFocus: (event) => {
            if (event.currentTarget.matches(":focus-visible")) setPreview(date);
          },
          onBlur: () => setPreview(null),
        })}
      />
      {(coarsePointer || draft) && (
        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onCancel}>
            {t("common:cancel")}
          </Button>
          <Button disabled={!draft} onClick={() => draft && onChange(draft)}>
            {t("apply")}
          </Button>
        </Group>
      )}
    </>
  );
}

function RollingRangeCaption({
  selected,
  startsEarlier,
  endsLater,
  label,
}: {
  selected: boolean;
  startsEarlier: boolean;
  endsLater: boolean;
  label: string;
}) {
  const { t } = useTranslation("calendar");
  return (
    <>
      <Text size="sm" c="dimmed" ta="center">
        {t("chooseEndMonth")}
      </Text>
      <Group
        justify="center"
        gap="xs"
        wrap="nowrap"
        aria-live="polite"
        aria-atomic="true"
      >
        <Badge variant="light" color={selected ? "gray" : undefined}>
          {selected ? t("selected") : t("preview")}
        </Badge>
        {startsEarlier && (
          <IconArrowLeft size={16} role="img" aria-label={t("startsEarlier")} />
        )}
        <Text size="sm" fw={500} ta="center">
          {label}
        </Text>
        {endsLater && (
          <IconArrowRight size={16} role="img" aria-label={t("endsLater")} />
        )}
      </Group>
    </>
  );
}
