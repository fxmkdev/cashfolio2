import { Button, Divider, Group, Popover, Stack, Text } from "@mantine/core";
import { useElementSize } from "@mantine/hooks";
import {
  IconAdjustmentsHorizontal,
  IconArrowsDiff,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
} from "@tabler/icons-react";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CalendarGrid } from "@/components/period-filter/calendar-grid";
import { PeriodChoice } from "@/components/period-filter/period-choice";
import {
  calendarSpan,
  parseCalendarRange,
} from "@/shared/reporting/calendar-range";
import type {
  ComparisonMode,
  ComparisonPeriod,
  ManualComparison,
} from "@/shared/reporting/comparison-calendar";
import { Temporal } from "@/shared/temporal";
import { useUserLocale } from "@/user-locale-context";
import { comparisonLabel, type ComparisonOptions } from "./-comparison-options";
import classes from "./-report-header.module.css";

function datesFor(
  period: ComparisonPeriod,
  locale: string,
  closingLabel?: string,
) {
  const dates = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  const end = new Date(period.to);
  return closingLabel
    ? [closingLabel, dates.format(end)].join(" · ")
    : dates.formatRange(new Date(period.from), end);
}

type Props = {
  period: string | null;
  options: ComparisonOptions;
  disabled: boolean;
  onChange: (mode: ComparisonMode) => void;
  children?: ReactNode;
};
function ComparisonCalendar({
  calendar,
  active,
  back,
  cancel,
  choose,
}: {
  calendar: NonNullable<ComparisonOptions["calendar"]>;
  active: ManualComparison | undefined;
  back: () => void;
  cancel: () => void;
  choose: (mode: ManualComparison) => void;
}) {
  const { t } = useTranslation("calendar");
  const locale = useUserLocale();
  const { unit, min, max, count } = calendar;
  const [draft, setDraft] = useState(active);
  const range = draft && parseCalendarRange(draft);
  const preview = draft && calendar.resolve(draft);
  const start = (active && parseCalendarRange(active)?.from) ?? max;
  // Keep both ends in view when a short selection crosses New Year.
  const initial =
    unit === "months" ? start.add({ months: Math.min(12, count - 1) }) : start;
  return (
    <Stack gap="xs">
      <Button
        variant="subtle"
        autoFocus
        px="xs"
        w="fit-content"
        onClick={back}
        leftSection={<IconChevronLeft size={16} />}
      >
        {t("reports:compareWith")}
      </Button>
      <Text size="sm" c="dimmed" px="xs">
        {unit === "months"
          ? t("reports:comparisonMonthHint")
          : t("reports:comparisonYearHint")}{" "}
        ·{" "}
        {unit === "months"
          ? t("monthCount", { count })
          : t("reports:coveredYears", { count })}
      </Text>
      <CalendarGrid
        unit={unit}
        min={min}
        latestStart={max}
        max={max.add({ [unit]: count - 1 })}
        initial={initial}
        span={range && calendarSpan(unit, range.from, range.to)}
        onSelect={(date) =>
          setDraft(calendar.manual(Temporal.PlainDate.from(date)))
        }
      />
      <Divider />
      <Group justify="space-between" gap="xs">
        <Text size="sm" fw={600} aria-live="polite">
          {preview && datesFor(preview, locale)}
        </Text>
        <Group gap="xs">
          <Button variant="default" onClick={cancel}>
            {t("common:cancel")}
          </Button>
          <Button
            disabled={!preview || draft === active}
            onClick={() => draft && choose(draft)}
          >
            {t("apply")}
          </Button>
        </Group>
      </Group>
    </Stack>
  );
}

type Panel = "settings" | "return" | "choices" | "calendar" | "back";
function ComparisonChoices({
  options,
  mobile,
  returning,
  choose,
  setPanel,
}: {
  options: ComparisonOptions;
  mobile: boolean;
  returning: boolean;
  choose: Props["onChange"];
  setPanel: (panel: Panel) => void;
}) {
  const { t } = useTranslation("reports");
  const locale = useUserLocale();
  const {
    mode,
    showPrevious,
    previous,
    showLastYear,
    lastYear,
    allowAverage,
    calendar,
    manual,
  } = options;
  const dates = manual && datesFor(manual.period, locale);
  function choice(value: ComparisonMode, period?: ComparisonPeriod) {
    const closingLabel =
      value === "previous" && options.balanceOnly
        ? t("closingBalance")
        : undefined;
    return (
      <PeriodChoice
        label={comparisonLabel(value, t, locale)}
        dates={period && datesFor(period, locale, closingLabel)}
        selected={mode === value}
        autoFocus={mobile && !returning && mode === value}
        onClick={() => choose(value)}
      />
    );
  }

  return (
    <Stack gap={2} data-testid="comparison-choices">
      {mobile ? (
        <Button
          variant="subtle"
          w="fit-content"
          px="xs"
          leftSection={<IconChevronLeft size={16} />}
          onClick={() => setPanel("return")}
        >
          {t("view")}
        </Button>
      ) : (
        <Text size="xs" fw={600} c="dimmed" px="xs" py={4}>
          {t("compareWith")}
        </Text>
      )}
      {showPrevious && choice("previous", previous)}
      {showLastYear && choice("lastYear", lastYear)}
      {allowAverage && choice("average")}
      {choice("off")}
      {calendar && (
        <>
          <Divider my={4} />
          <Button
            variant="subtle"
            justify="space-between"
            px="xs"
            fullWidth
            autoFocus={returning || (mobile && !!manual)}
            aria-description={dates}
            data-autofocus={!!manual || undefined}
            onClick={() => setPanel("calendar")}
            rightSection={<IconChevronRight size={16} />}
          >
            {t("calendar:custom")}
          </Button>
          {dates && (
            <Text px="xs" size="xs" c="dimmed">
              {dates}
            </Text>
          )}
        </>
      )}
    </Stack>
  );
}

export function ComparisonPicker({
  options,
  disabled,
  onChange,
  period,
  children,
}: Props) {
  const { t } = useTranslation("reports");
  const locale = useUserLocale();
  const { ref, width } = useElementSize<HTMLButtonElement>();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [current, setCurrent] = useState(period);
  if (current !== period) {
    setCurrent(period);
    setPanel(null);
  }
  const { mode, calendar, manual } = options;
  const mobile = !!children;
  const label = t("compareWith");
  const selected = comparisonLabel(mode, t, locale);
  const close = () => setPanel(null);
  // A container resize can hide either trigger. Release its focus trap too.
  useEffect(() => {
    if (width === 0) setPanel(null);
  }, [width]);
  function choose(value: ComparisonMode) {
    close();
    onChange(value);
  }
  const triggerProps = {
    disabled,
    "aria-label": label,
    "aria-description": selected,
    title: label,
    leftSection: <IconArrowsDiff size={16} />,
    rightSection: <IconChevronDown size={14} />,
  };
  const toggle = () => setPanel(panel ? null : mobile ? "settings" : "choices");
  const settings = panel === "settings" || panel === "return";
  const size = panel === "calendar" ? 38 : settings ? 18 : 25;
  return (
    <Popover
      position="bottom-end"
      opened={!!panel}
      onChange={(open) => {
        if (!open) close();
      }}
      shadow="md"
      trapFocus
      returnFocus
      withinPortal={false}
      middlewares={{ flip: false, shift: { padding: 8 }, size: { padding: 8 } }}
      width={`min(${size}rem, calc(100vw - 2rem))`}
    >
      <Popover.Target>
        {mobile ? (
          <Button
            ref={ref}
            onClick={toggle}
            variant="default"
            aria-label={t("view")}
            className={classes.view}
            px="xs"
          >
            <IconAdjustmentsHorizontal size={18} />
            <span className={classes.viewLabel}>{t("view")}</span>
          </Button>
        ) : (
          <Button
            {...triggerProps}
            ref={ref}
            onClick={toggle}
            variant="default"
            className={classes.secondary}
            maw="14rem"
            px="xs"
          >
            <Text span size="sm" fw={500} truncate>
              {selected}
            </Text>
          </Button>
        )}
      </Popover.Target>
      <Popover.Dropdown
        className={mobile ? classes.panel : classes.comparisonPanel}
      >
        {panel &&
          (settings ? (
            <Stack gap="sm">
              {children}
              {options.visible && (
                <div>
                  <Text size="sm" fw={500}>
                    {label}
                  </Text>
                  <Button
                    {...triggerProps}
                    variant="default"
                    px="xs"
                    fullWidth
                    justify="space-between"
                    autoFocus={panel === "return"}
                    onClick={() => setPanel("choices")}
                  >
                    {selected}
                  </Button>
                </div>
              )}
            </Stack>
          ) : panel === "calendar" && calendar ? (
            <ComparisonCalendar
              calendar={calendar}
              active={manual?.value}
              back={() => setPanel("back")}
              cancel={close}
              choose={choose}
            />
          ) : (
            <ComparisonChoices
              options={options}
              mobile={mobile}
              returning={panel === "back"}
              choose={choose}
              setPanel={setPanel}
            />
          ))}
      </Popover.Dropdown>
    </Popover>
  );
}
