import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Button,
  Divider,
  Group,
  Popover,
  Stack,
  Text,
  Title,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import {
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconX,
} from "@tabler/icons-react";
import { SplitButtonGroup } from "@/components/controls/split-button";
import { useUserLocale } from "@/user-locale-context";
import {
  selectionLabel,
  type CalendarSelection,
} from "@/shared/reporting/period-selector-model";
import type { getPeriodFilterControls } from "./period-filter-controls";
import { FreeSelection } from "./free-selection";
import classes from "./period-filter-action.module.css";

export type PeriodFilterActionProps = ReturnType<
  typeof getPeriodFilterControls
> & {
  heading?: boolean;
  clearFilterLabel?: string;
  clearFilterDisabled?: boolean;
  onClearFilter?: () => void;
};

function QuickPicks({
  picker,
  choose,
  browse,
  returning,
}: {
  picker: CalendarSelection;
  choose: (value: string) => void;
  browse: () => void;
  returning: boolean;
}) {
  const { t } = useTranslation("calendar");
  const locale = useUserLocale();
  const { picks } = picker;
  function row(label: string, choice: typeof picks.currentMonth) {
    if (!choice) return null;
    const dates = selectionLabel(choice.selection, locale);
    return (
      <UnstyledButton
        data-autofocus={choice.selected || undefined}
        aria-label={label}
        aria-description={dates}
        key={choice.value}
        className={classes.choice}
        aria-pressed={choice.selected}
        onClick={() => choose(choice.value)}
      >
        <Text span size="sm" fw={500}>
          {label}
        </Text>
        <Group gap={4} wrap="nowrap" justify="flex-end">
          <Text
            span
            size="xs"
            ta="right"
            c={choice.selected ? undefined : "dimmed"}
          >
            {dates}
          </Text>
          {choice.selected && <IconCheck size={16} />}
        </Group>
      </UnstyledButton>
    );
  }
  return (
    <Stack gap={2} data-testid="period-quick-picks">
      <Text size="xs" fw={600} c="dimmed" px="xs" py={4}>
        {t("quick")}
      </Text>
      {row(t("thisMonth"), picks.currentMonth)}
      {row(t("lastMonth"), picks.lastMonth)}
      {row(t("thisYear"), picks.currentYear)}
      {row(t("lastYear"), picks.lastYear)}
      {(picks.lastTwelve || picks.complete || picks.noClosedMonths) && (
        <>
          <Divider my={4} />
          <Text size="xs" fw={600} c="dimmed" px="xs" py={4}>
            {t("completed")}
          </Text>
          {row(t("lastTwelve"), picks.lastTwelve)}
          {picks.spans.map(({ n, choice }) =>
            row(t("reports:lastYears", { number: n }), choice),
          )}
          {row(t("allCompleteYears"), picks.complete)}
          {picks.noClosedMonths && !picks.complete && (
            <Text size="sm" c="dimmed" px="xs">
              {picker.empty ? t("noCompletedDays") : t("noClosedMonths")}
            </Text>
          )}
        </>
      )}
      <Divider my={4} />
      {row(t("allTime"), picks.all)}
      <Button
        variant="subtle"
        justify="space-between"
        px="xs"
        fullWidth
        disabled={picker.empty}
        autoFocus={returning}
        onClick={browse}
        rightSection={<IconChevronRight size={16} />}
      >
        {t("custom")}
      </Button>
    </Stack>
  );
}

export function PeriodFilterAction(controls: PeriodFilterActionProps) {
  const { picker, onClearFilter, selectedPeriodLabel, heading } = controls;
  const locale = useUserLocale();
  const { t } = useTranslation("calendar");
  const [panel, setPanel] = useState<"quick" | "free" | "back" | null>(null);
  const [applied, setApplied] = useState(selectedPeriodLabel);
  if (applied !== selectedPeriodLabel) {
    setApplied(selectedPeriodLabel);
    setPanel(null);
  }
  const close = () => setPanel(null);
  const choose = (value: string) => {
    close();
    controls.onPeriodChange(value);
  };
  function arrow(dir: 1 | -1) {
    if (picker.lifetime) return null;
    const target = dir === 1 ? picker.next : picker.previous;
    const name = dir === 1 ? t("nextPeriod") : t("previousPeriod");
    const destination = target
      ? selectionLabel(target.selection, locale)
      : undefined;
    const Icon = dir === 1 ? IconChevronRight : IconChevronLeft;
    return (
      <Tooltip
        label={destination}
        disabled={!target}
        events={{ hover: true, focus: true, touch: false }}
      >
        <Button
          variant={heading ? "subtle" : "default"}
          color={heading ? "gray" : undefined}
          px={heading ? 6 : "xs"}
          aria-label={name}
          aria-description={destination}
          disabled={!target}
          onClick={() => {
            close();
            controls.onPeriodStep(dir);
          }}
        >
          <Icon size={16} />
        </Button>
      </Tooltip>
    );
  }
  const selector = (
    <Popover
      opened={!!panel}
      onChange={(open) => setPanel(open ? "quick" : null)}
      position={heading ? "bottom-start" : "bottom-end"}
      trapFocus
      returnFocus
      shadow="md"
      middlewares={{ flip: true, shift: { crossAxis: true, padding: 8 } }}
    >
      <Popover.Target>
        <Button
          variant={heading ? "subtle" : "default"}
          color={heading ? "gray" : undefined}
          data-heading={heading || undefined}
          justify="center"
          onClick={() => setPanel(panel ? null : "quick")}
          className={classes.trigger}
          data-testid="period-picker-trigger"
        >
          <span className={classes.triggerContent}>
            <span className={classes.triggerLabel}>
              {controls.periodMode === "rolling" && !picker.active
                ? t("rolling")
                : selectedPeriodLabel}
            </span>
            <IconChevronDown size={16} />
          </span>
        </Button>
      </Popover.Target>
      <Popover.Dropdown
        p="xs"
        className={classes.dropdown}
        w={
          panel === "free"
            ? "min(34rem, calc(100vw - 1rem))"
            : "min(25rem, calc(100vw - 1rem))"
        }
      >
        {panel === "free" ? (
          <FreeSelection
            picker={picker}
            choose={choose}
            back={() => setPanel("back")}
            cancel={close}
          />
        ) : (
          <>
            <QuickPicks
              picker={picker}
              choose={choose}
              returning={panel === "back"}
              browse={() => setPanel("free")}
            />
            {onClearFilter && (
              <>
                <Divider my={4} />
                <Button
                  fullWidth
                  variant="subtle"
                  color="gray"
                  leftSection={<IconX size={16} />}
                  disabled={controls.clearFilterDisabled}
                  onClick={() => {
                    close();
                    onClearFilter();
                  }}
                >
                  {controls.clearFilterLabel ?? t("clear")}
                </Button>
              </>
            )}
          </>
        )}
      </Popover.Dropdown>
    </Popover>
  );
  if (heading) {
    return (
      <Group wrap="nowrap" gap={2} miw={0}>
        {arrow(-1)}
        <Title order={2} className={classes.heading}>
          {selector}
        </Title>
        {arrow(1)}
      </Group>
    );
  }
  return (
    <SplitButtonGroup maw="100%">
      {arrow(-1)}
      {selector}
      {arrow(1)}
    </SplitButtonGroup>
  );
}
