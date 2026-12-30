import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  Divider,
  Popover,
  SegmentedControl,
  Stack,
  Text,
} from "@mantine/core";
import { MonthPicker, YearPicker } from "@mantine/dates";
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconX,
} from "@tabler/icons-react";
import { SplitButtonGroup } from "@/components/controls/split-button";
import type { PeriodMode } from "@/shared/reporting/period-selector-model";
import type { getPeriodFilterControls } from "./period-filter-controls";
import { RollingMonthPicker } from "./rolling-month-picker";
import classes from "./period-filter-action.module.css";

export type PeriodFilterActionProps = ReturnType<
  typeof getPeriodFilterControls
> & {
  clearFilterLabel?: string;
  clearFilterDisabled?: boolean;
  onClearFilter?: () => void;
};

export function PeriodFilterAction({
  periodMode,
  rolling,
  selectedPeriodLabel,
  canGoToPreviousPeriod,
  canGoToNextPeriod,
  onPeriodStep,
  selectedMonthValue,
  selectedYearValue,
  monthPickerDefaultValue,
  yearPickerDefaultValue,
  minMonthPickerDate,
  maxMonthPickerDate,
  minYearPickerDate,
  maxYearPickerDate,
  onMonthPickerChange,
  onYearPickerChange,
  clearFilterLabel,
  clearFilterDisabled = true,
  onClearFilter,
}: PeriodFilterActionProps) {
  const { t } = useTranslation("calendar");
  // Only the open picker has a draft. The trigger and arrows use the applied period.
  const [pickerMode, setPickerMode] = useState<PeriodMode | null>(null);
  const showRolling =
    pickerMode === "rolling" && rolling && !rolling.noClosedMonths;

  function closePicker() {
    setPickerMode(null);
  }

  function selectMonth(date: string | null) {
    if (!date) return;
    closePicker();
    onMonthPickerChange(date, pickerMode === "rolling" ? "rolling" : "month");
  }

  function stepPeriod(step: -1 | 1) {
    closePicker();
    onPeriodStep(step);
  }

  return (
    <SplitButtonGroup>
      <Button
        variant="default"
        px="xs"
        aria-label={t("previousPeriod")}
        disabled={!canGoToPreviousPeriod}
        onClick={() => stepPeriod(-1)}
      >
        <IconChevronLeft size={16} />
      </Button>
      <Popover
        opened={pickerMode !== null}
        onChange={(opened) => setPickerMode(opened ? periodMode : null)}
        position="bottom-end"
        trapFocus={showRolling}
        returnFocus={showRolling}
        middlewares={
          showRolling
            ? { flip: true, shift: { crossAxis: true, padding: 8 } }
            : undefined
        }
        shadow="md"
        withArrow={!showRolling}
      >
        <Popover.Target>
          <Button
            variant="default"
            justify="center"
            w={
              periodMode === "rolling" || periodMode === "multi-year"
                ? "auto"
                : "clamp(8.5rem, 16vw, 12rem)"
            }
            onClick={() =>
              setPickerMode(pickerMode === null ? periodMode : null)
            }
            className={classes.trigger}
            data-testid="period-picker-trigger"
          >
            <span className={classes.triggerContent}>
              <span className={classes.triggerLabel}>
                {periodMode === "rolling" && rolling?.noClosedMonths
                  ? t("rolling")
                  : selectedPeriodLabel}
              </span>
              <IconChevronDown size={16} />
            </span>
          </Button>
        </Popover.Target>
        <Popover.Dropdown
          p="xs"
          className={showRolling ? classes.rollingDropdown : undefined}
        >
          <Stack
            gap="xs"
            className={showRolling ? classes.rollingContent : undefined}
          >
            <SegmentedControl<PeriodMode>
              fullWidth
              size="sm"
              aria-label={t("mode")}
              value={pickerMode ?? periodMode}
              onChange={setPickerMode}
              data={[
                { label: t("month"), value: "month" },
                { label: t("year"), value: "year" },
                ...(rolling
                  ? [{ label: t("rolling"), value: "rolling" as const }]
                  : []),
              ]}
            />
            {pickerMode === "rolling" &&
              rolling &&
              (rolling.noClosedMonths ? (
                <Text size="sm" c="dimmed">
                  {t("noClosedMonths")}
                </Text>
              ) : (
                <RollingMonthPicker
                  {...rolling}
                  onChange={selectMonth}
                  onCancel={closePicker}
                />
              ))}
            {pickerMode === "month" && (
              <MonthPicker
                data-testid="period-month-picker"
                value={selectedMonthValue}
                defaultDate={monthPickerDefaultValue}
                onChange={selectMonth}
                minDate={minMonthPickerDate}
                maxDate={maxMonthPickerDate}
              />
            )}
            {pickerMode === "year" && (
              <YearPicker
                data-testid="period-year-picker"
                value={selectedYearValue}
                defaultDate={yearPickerDefaultValue}
                onChange={(date) => {
                  if (!date) return;
                  closePicker();
                  onYearPickerChange(date);
                }}
                minDate={minYearPickerDate}
                maxDate={maxYearPickerDate}
              />
            )}
            {onClearFilter ? (
              <>
                <Divider />
                <Button
                  fullWidth
                  size="sm"
                  variant="subtle"
                  color="gray"
                  leftSection={<IconX size={16} />}
                  disabled={clearFilterDisabled}
                  onClick={() => {
                    closePicker();
                    onClearFilter();
                  }}
                >
                  {clearFilterLabel ?? t("clear")}
                </Button>
              </>
            ) : null}
          </Stack>
        </Popover.Dropdown>
      </Popover>
      <Button
        variant="default"
        px="xs"
        aria-label={t("nextPeriod")}
        disabled={!canGoToNextPeriod}
        onClick={() => stepPeriod(1)}
      >
        <IconChevronRight size={16} />
      </Button>
    </SplitButtonGroup>
  );
}
