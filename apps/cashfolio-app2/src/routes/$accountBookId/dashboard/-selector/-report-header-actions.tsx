import type { ReportDisplay } from "../-display";
import type { TFunction } from "i18next";
import { Group, Select, Text } from "@mantine/core";
import {
  IconCalculator,
  IconChevronDown,
  IconHierarchy,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import { ComparisonPicker } from "./-comparison-picker";
import { comparisonLabel, type ComparisonOptions } from "./-comparison-options";
import { useUserLocale } from "@/user-locale-context";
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
import type { useReportPageSessionState } from "./-page-session-state";
import classes from "./-report-header.module.css";

export type ReportHeaderProps = {
  options: ComparisonOptions;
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
  inView = false,
  description,
}: ReportHeaderProps & { inView?: boolean; description?: string }) {
  const { t } = useTranslation("calendar");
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
    </>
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
  const locale = useUserLocale();
  const options = { ...props, description };
  const picker = {
    period: period.selectedPeriodLabel,
    options: props.options,
    disabled: !session.ready,
    onChange: session.setComparison,
  };
  return (
    <>
      <header className={classes.toolbar} data-report-toolbar>
        <Group wrap="nowrap" justify="space-between" gap="xs">
          <PeriodFilterAction {...period} heading />
          <Group wrap="nowrap" gap="xs" style={{ flexShrink: 0 }}>
            <ReportOptions {...options} />
            {props.options.visible && <ComparisonPicker {...picker} />}
            <ComparisonPicker {...picker}>
              <ReportOptions {...options} inView />
            </ComparisonPicker>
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
                {comparisonLabel(session.comparison, t, locale)}
              </Text>
            ))}
        </Group>
      </header>
      <CoverageDetails display={display} description={description} />
    </>
  );
}
