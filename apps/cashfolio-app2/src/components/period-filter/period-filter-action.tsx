import { LIFETIME_PRESETS } from "@/shared/reporting/lifetime-period";
import {
  YEAR_SPANS,
  type YearSpan,
} from "@/shared/reporting/multi-year-period";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  Divider,
  Group,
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

export function PeriodFilterAction(controls: PeriodFilterActionProps) {
  const {
    periodMode,
    rolling,
    selectedPeriodLabel,
    canGoToPreviousPeriod,
    canGoToNextPeriod,
    onPeriodStep,
    clearFilterLabel,
    clearFilterDisabled = true,
    onClearFilter,
  } = controls;
  const { t } = useTranslation("calendar");
  // Only the open picker has a draft. The trigger and arrows use the applied period.
  const [draft, setDraft] = useState<{
    applied: PeriodMode;
    span?: YearSpan;
    mode: PeriodMode;
  } | null>(null);
  // Back/Forward can change the applied mode and remove a picker option.
  if (draft && draft.applied !== periodMode) setDraft(null);
  const pickerMode = draft?.mode ?? null;

  const selectedLifetime =
    pickerMode === "multi-year" && !draft?.span
      ? controls.multiYear?.lifetime
      : undefined;

  function setPickerMode(
    mode: PeriodMode | null,
    span = controls.multiYear?.requestedYears,
  ) {
    setDraft(mode ? { applied: periodMode, mode, span } : null);
  }

  const showRolling =
    pickerMode === "rolling" && rolling && !rolling.noClosedMonths;

  function closePicker() {
    setPickerMode(null);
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
        trapFocus={controls.offerSpans || showRolling}
        returnFocus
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
          className={
            showRolling || controls.multiYear
              ? classes.rollingDropdown
              : undefined
          }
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
              onChange={(mode) => setPickerMode(mode)}
              data={[
                { label: t("month"), value: "month" },
                { label: t("year"), value: "year" },
                ...(rolling
                  ? [{ label: t("rolling"), value: "rolling" as const }]
                  : []),
              ]}
            />
            {controls.offerSpans && controls.multiYear && (
              <>
                <Group gap={4} grow wrap="nowrap">
                  {YEAR_SPANS.map((span) => (
                    <Button
                      size="xs"
                      px={4}
                      key={span}
                      data-autofocus={
                        span ===
                          (controls.multiYear?.requestedYears ??
                            YEAR_SPANS[0]) || undefined
                      }
                      variant={
                        pickerMode === "multi-year" && draft?.span === span
                          ? "filled"
                          : "light"
                      }
                      aria-pressed={
                        pickerMode === "multi-year" && draft?.span === span
                      }
                      disabled={controls.multiYear?.noCompleteYears}
                      onClick={() => setPickerMode("multi-year", span)}
                    >
                      {t("reports:spanYears", { number: span })}
                    </Button>
                  ))}
                </Group>
                {LIFETIME_PRESETS.map((kind) => (
                  <Button
                    key={kind}
                    size="xs"
                    fullWidth
                    variant={selectedLifetime === kind ? "filled" : "light"}
                    aria-pressed={selectedLifetime === kind}
                    disabled={
                      kind === "all-complete-years" &&
                      controls.multiYear?.noCompleteYears
                    }
                    onClick={() => {
                      closePicker();
                      controls.multiYear?.selectLifetime(kind);
                    }}
                  >
                    {kind === "all-time" ? t("allTime") : t("allCompleteYears")}
                  </Button>
                ))}
                {controls.multiYear.noCompleteYears && (
                  <Text size="sm" c="dimmed">
                    {t("noCompleteYears")}
                  </Text>
                )}
              </>
            )}
            {pickerMode && (pickerMode !== "multi-year" || draft?.span) && (
              <PeriodPickerGrid
                mode={pickerMode}
                span={draft?.span}
                controls={controls}
                onClose={closePicker}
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

function PeriodPickerGrid({
  span,
  mode,
  controls,
  onClose,
}: {
  mode: PeriodMode;
  controls: PeriodFilterActionProps;
  span?: YearSpan;
  onClose: () => void;
}) {
  const { t } = useTranslation("calendar");
  const { rolling } = controls;

  function select(date: string | null) {
    if (!date) return;
    onClose();
    if (mode === "year" || mode === "multi-year")
      controls.onYearPickerChange(date, mode, span);
    else controls.onMonthPickerChange(date, mode);
  }

  if (mode === "rolling") {
    if (!rolling) return null;
    return rolling.noClosedMonths ? (
      <Text size="sm" c="dimmed">
        {t("noClosedMonths")}
      </Text>
    ) : (
      <RollingMonthPicker {...rolling} onChange={select} onCancel={onClose} />
    );
  }

  if (mode === "month") {
    return (
      <MonthPicker
        data-testid="period-month-picker"
        value={controls.selectedMonthValue}
        defaultDate={controls.monthPickerDefaultValue}
        onChange={select}
        minDate={controls.minMonthPickerDate}
        maxDate={controls.maxMonthPickerDate}
      />
    );
  }

  const multi = mode === "multi-year" ? controls.multiYear : undefined;
  if (multi?.noCompleteYears) return null;
  const years = multi ?? controls;
  return (
    <>
      {controls.offerSpans && multi && span && (
        <>
          <Button
            size="xs"
            variant="light"
            onClick={() => {
              onClose();
              multi.selectPreset(span);
            }}
          >
            {t("reports:lastYears", { number: span })}
          </Button>
          <Text size="sm">{t("reports:chooseEndYear")}</Text>
        </>
      )}
      <YearPicker
        key={mode}
        data-testid="period-year-picker"
        value={years.selectedYearValue}
        defaultDate={
          multi
            ? (multi.selectedYearValue ?? multi.latest)
            : controls.yearPickerDefaultValue
        }
        onChange={select}
        minDate={years.minYearPickerDate}
        maxDate={years.maxYearPickerDate}
      />
    </>
  );
}
