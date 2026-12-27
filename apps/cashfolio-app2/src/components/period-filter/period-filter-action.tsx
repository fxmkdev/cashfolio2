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

import classes from "./period-filter-action.module.css";

export type PeriodFilterActionProps = {
  periodMode: PeriodMode;
  allowRolling?: boolean;
  noClosedMonths?: boolean;
  selectedPeriodLabel: string;
  pickerOpened: boolean;
  onPickerOpenedChange: (opened: boolean) => void;
  canGoToPreviousPeriod: boolean;
  canGoToNextPeriod: boolean;
  onPeriodModeChange: (nextMode: string) => void;
  onPeriodStep: (step: -1 | 1) => void;
  selectedMonthValue: string | null;
  selectedYearValue: string | null;
  monthPickerDefaultValue: string;
  yearPickerDefaultValue: string;
  minMonthPickerDate: Date;
  maxMonthPickerDate: Date;
  minYearPickerDate: Date;
  maxYearPickerDate: Date;
  onMonthPickerChange: (nextValue: string | null) => void;
  onYearPickerChange: (nextValue: string | null) => void;
  clearFilterLabel?: string;
  clearFilterDisabled?: boolean;
  onClearFilter?: () => void;
};

export function PeriodFilterAction({
  periodMode,
  allowRolling = false,
  noClosedMonths = false,
  selectedPeriodLabel,
  pickerOpened,
  onPickerOpenedChange,
  canGoToPreviousPeriod,
  canGoToNextPeriod,
  onPeriodModeChange,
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

  return (
    <SplitButtonGroup>
      <Button
        variant="default"
        px="xs"
        aria-label={t("previousPeriod")}
        disabled={!canGoToPreviousPeriod}
        onClick={() => onPeriodStep(-1)}
      >
        <IconChevronLeft size={16} />
      </Button>
      <Popover
        opened={pickerOpened}
        onChange={onPickerOpenedChange}
        position="bottom-end"
        shadow="md"
        withArrow
      >
        <Popover.Target>
          <Button
            variant="default"
            justify="center"
            w={periodMode === "rolling" ? "auto" : "clamp(8.5rem, 16vw, 12rem)"}
            onClick={() => onPickerOpenedChange(!pickerOpened)}
            className={classes.trigger}
            data-testid="period-picker-trigger"
          >
            <span className={classes.triggerContent}>
              <span className={classes.triggerLabel}>
                {selectedPeriodLabel}
              </span>
              <IconChevronDown size={16} />
            </span>
          </Button>
        </Popover.Target>
        <Popover.Dropdown p="xs">
          <Stack gap="xs">
            <SegmentedControl
              fullWidth
              size="sm"
              aria-label={t("mode")}
              value={periodMode}
              onChange={onPeriodModeChange}
              data={[
                { label: t("month"), value: "month" },
                { label: t("year"), value: "year" },
                ...(allowRolling || periodMode === "rolling"
                  ? [{ label: "12 Months", value: "rolling" }]
                  : []),
              ]}
            />
            {periodMode === "rolling" && !noClosedMonths && (
              <Text size="sm" fw={500}>
                Ending Month
              </Text>
            )}
            {noClosedMonths ? (
              <Text size="sm" c="dimmed">
                No completed months yet.
              </Text>
            ) : periodMode !== "year" ? (
              <MonthPicker
                key={periodMode}
                data-testid="period-month-picker"
                value={selectedMonthValue}
                defaultDate={monthPickerDefaultValue}
                onChange={onMonthPickerChange}
                minDate={minMonthPickerDate}
                maxDate={maxMonthPickerDate}
              />
            ) : (
              <YearPicker
                data-testid="period-year-picker"
                value={selectedYearValue}
                defaultDate={yearPickerDefaultValue}
                onChange={onYearPickerChange}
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
                  onClick={onClearFilter}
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
        onClick={() => onPeriodStep(1)}
      >
        <IconChevronRight size={16} />
      </Button>
    </SplitButtonGroup>
  );
}
