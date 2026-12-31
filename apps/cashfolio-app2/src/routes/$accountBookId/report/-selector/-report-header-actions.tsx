import type { ReportDisplay } from "../-display";
import type { TFunction } from "i18next";
import { Button, Group, Popover, Select, Stack, Text } from "@mantine/core";
import {
  IconArrowsDiff,
  IconCalculator,
  IconChevronDown,
  IconHierarchy,
  IconAdjustmentsHorizontal,
} from "@tabler/icons-react";
import { useDisclosure, useElementSize } from "@mantine/hooks";
import { useEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  PeriodFilterAction,
  type PeriodFilterActionProps,
} from "@/components/period-filter/period-filter-action";
import { useHydrated } from "@/hooks/use-hydrated";
import {
  isReportingGrouping,
  reportingGroupingOptions,
} from "@/shared/reporting/reporting-grouping";
import {
  isComparisonMode,
  type useReportPageSessionState,
} from "./-page-session-state";
import classes from "./-report-header.module.css";

export type ReportHeaderProps = {
  allowPrevious: boolean;
  display?: ReportDisplay;
  session: ReturnType<typeof useReportPageSessionState>;
  period: PeriodFilterActionProps;
};

function unitDescription(display: ReportDisplay, t: TFunction<"calendar">) {
  const coverage = display.overview.multiYear;
  if (!display.units.includes("monthlyAverage"))
    return coverage && "partialYears" in coverage && coverage.partialYears
      ? t("reports:wholeUnitsRequired")
      : t("reports:monthlyRequiresTwo");
  if (coverage && !display.units.includes("annualAverage"))
    return "partialYears" in coverage && coverage.partialYears
      ? t("reports:wholeYearsRequired")
      : t("reports:annualRequiresTwo");
}

function ReportOptions({
  session,
  display,
  period,
  allowPrevious,
  inView = false,
  description,
}: ReportHeaderProps & { inView?: boolean; description?: string }) {
  const { t } = useTranslation("calendar");
  const allowAverage =
    period.periodMode !== "multi-year" && display?.unit !== "monthlyAverage";
  const isHydrated = useHydrated();

  function control(label: string, icon: ReactNode) {
    return inView
      ? {
          label,
          // Keep options inside the focus trap but outside the panel's clipping area.
          comboboxProps: {
            withinPortal: false,
            floatingStrategy: "fixed" as const,
            middlewares: { shift: { crossAxis: true, padding: 8 } },
          },
        }
      : {
          "aria-label": label,
          title: label,
          leftSection: icon,
          leftSectionWidth: 30,
          rightSection: <IconChevronDown size={14} />,
          rightSectionWidth: 26,
          classNames: { input: classes.input },
          comboboxProps: {
            width: "max-content",
            position: "bottom-end" as const,
          },
        };
  }

  return (
    <>
      <Select
        {...control(t("reports:groupBy"), <IconHierarchy size={16} />)}
        className={inView ? undefined : classes.secondary}
        disabled={!isHydrated}
        data={reportingGroupingOptions(t)}
        value={session.selectedGrouping}
        allowDeselect={false}
        onChange={(value) => {
          if (isReportingGrouping(value)) session.setSelectedGrouping(value);
        }}
      />
      {display && (
        <Select
          {...control(t("reports:showAs"), <IconCalculator size={16} />)}
          className={inView ? classes.mobile : classes.unit}
          disabled={!session.ready || display.units.length === 1}
          allowDeselect={false}
          aria-description={description}
          data={display.units.map((value) => ({
            value,
            label: display.labels[value],
          }))}
          value={display.unit}
          onChange={(value) => {
            const unit = display.units.find((unit) => value === unit);
            if (unit) session.setShowAs(display.key, unit);
          }}
        />
      )}
      {(allowPrevious || allowAverage) && (
        <Select
          {...control(t("reports:compareWith"), <IconArrowsDiff size={16} />)}
          className={inView ? undefined : classes.secondary}
          disabled={!session.ready}
          data={[
            { value: "previous", label: t("previousPeriod") },
            ...(allowAverage
              ? [{ value: "average", label: t("reports:historicalAverage") }]
              : []),
            { value: "off", label: t("reports:comparisonOff") },
          ]}
          value={session.comparison}
          allowDeselect={false}
          onChange={(value) => {
            if (isComparisonMode(value)) session.setComparison(value);
          }}
        />
      )}
    </>
  );
}

function ReportViewMenu({ children }: { children: ReactNode }) {
  const { t } = useTranslation("reports");
  const view = t("view");
  const { ref, width } = useElementSize<HTMLButtonElement>();
  const [opened, { close, toggle, set }] = useDisclosure();

  // A wider report hides the trigger. Release the popover's keyboard trap too.
  useEffect(() => {
    if (width === 0) close();
  }, [width, close]);

  return (
    <Popover
      position="bottom-end"
      opened={opened}
      onChange={set}
      shadow="md"
      trapFocus
      returnFocus
      withinPortal={false}
      middlewares={{ flip: false, size: { padding: 8 } }}
      width="min(18rem, calc(100vw - 2rem))"
    >
      <Popover.Target>
        <Button
          ref={ref}
          onClick={toggle}
          variant="default"
          aria-label={view}
          className={classes.view}
          px="xs"
        >
          <IconAdjustmentsHorizontal size={18} />
          <span className={classes.viewLabel}>{view}</span>
        </Button>
      </Popover.Target>
      <Popover.Dropdown className={classes.panel}>
        <Stack gap="sm">{children}</Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

function CoverageDetails({
  display,
  description,
}: {
  display?: ReportDisplay;
  description?: string;
}) {
  const { t } = useTranslation("calendar");
  const coverage = display?.overview.multiYear;
  const preset = coverage?.lifetime;
  const name =
    preset === "all-time"
      ? t("allTime")
      : preset === "all-complete-years"
        ? t("allCompleteYears")
        : undefined;
  return (
    <div className={classes.details}>
      {display && (
        <Text size="sm" c="dimmed">
          {[
            name,
            display.duration,
            preset === "all-time" ? undefined : display.range,
          ]
            .filter(Boolean)
            .join(" · ")}
        </Text>
      )}
      {coverage?.requestedYears &&
        coverage.yearCount < coverage.requestedYears && (
          <Text role="status" size="sm">
            {t("reports:availableYears", {
              available: coverage.yearCount,
              requested: coverage.requestedYears,
            })}
          </Text>
        )}
      {description && (
        <Text size="sm" c="dimmed">
          {description}
        </Text>
      )}
    </div>
  );
}

export function ReportHeader({
  comparisonDetails,
  ...props
}: ReportHeaderProps & { comparisonDetails?: ReactNode }) {
  const { display, period, session } = props;
  const { t } = useTranslation("calendar");
  const description = display && unitDescription(display, t);
  const options = { ...props, description };
  return (
    <>
      <header className={classes.toolbar} data-report-toolbar>
        <Group wrap="nowrap" justify="space-between" gap="xs">
          <PeriodFilterAction {...period} heading />
          <Group wrap="nowrap" gap="xs" style={{ flexShrink: 0 }}>
            <ReportOptions {...options} />
            <ReportViewMenu>
              <ReportOptions {...options} inView />
            </ReportViewMenu>
          </Group>
        </Group>
        <Group gap="xs" c="dimmed" className={classes.context}>
          {display && (
            <Text className={classes.mobile} size="sm">
              {display.labels[display.unit]}
            </Text>
          )}
          {comparisonDetails ||
            (session.comparison !== "off" && (
              <Text size="sm" className={classes.compactComparison}>
                {session.comparison === "previous"
                  ? t("previousPeriod")
                  : t("reports:historicalAverage")}
              </Text>
            ))}
        </Group>
      </header>
      <CoverageDetails display={display} description={description} />
    </>
  );
}
