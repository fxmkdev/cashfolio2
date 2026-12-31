import type { ReportDisplay } from "../-display";
import type { TFunction } from "i18next";
import { Flex, Select, Title, Text } from "@mantine/core";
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

export function ReportHeading({
  label,
  display,
}: {
  label: string;
  display?: ReportDisplay;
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
    <div>
      <Title order={2}>{label}</Title>
      {display && (
        <Text size="sm">
          {[
            name,
            display.unitLabel,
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
    </div>
  );
}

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

export function ReportHeaderActions({
  session,
  display,
  period,
  allowPrevious,
}: {
  allowPrevious: boolean;
  display?: ReportDisplay;
  session: ReturnType<typeof useReportPageSessionState>;
  period: PeriodFilterActionProps;
}) {
  const { t } = useTranslation("calendar");
  const monthly = display?.unit === "monthlyAverage";
  const isHydrated = useHydrated();
  return (
    <Flex
      gap="sm"
      wrap="wrap"
      maw="100%"
      direction={{ base: "column", sm: "row" }}
      align={{ base: "stretch", sm: "flex-end" }}
      w={{ base: "100%", sm: "auto" }}
    >
      <Select
        label={t("reports:groupBy")}
        disabled={!isHydrated}
        w={{ base: "100%", sm: "13rem" }}
        data={reportingGroupingOptions(t)}
        value={session.selectedGrouping}
        allowDeselect={false}
        onChange={(value) => {
          if (isReportingGrouping(value)) session.setSelectedGrouping(value);
        }}
      />
      {(allowPrevious || (period.periodMode !== "multi-year" && !monthly)) && (
        <Select
          label={t("reports:compareWith")}
          disabled={!session.ready}
          w={{ base: "100%", sm: "14rem" }}
          data={[
            { value: "previous", label: t("previousPeriod") },
            ...(period.periodMode !== "multi-year" && !monthly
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
      {display && (
        <Select
          label={t("reports:showAs")}
          disabled={!session.ready || display.units.length === 1}
          w={{ base: "100%", sm: "14rem" }}
          allowDeselect={false}
          description={unitDescription(display, t)}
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
      <PeriodFilterAction {...period} />
    </Flex>
  );
}
