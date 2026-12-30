import { useDisplay } from "../-display";
import { Flex, Select } from "@mantine/core";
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

export function ReportHeaderActions({
  session,
  period,
}: {
  session: ReturnType<typeof useReportPageSessionState>;
  period: PeriodFilterActionProps;
}) {
  const { t } = useTranslation("calendar");
  const display = useDisplay();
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
      {period.periodMode !== "multi-year" && (
        <Select
          label={t("reports:compareWith")}
          disabled={!session.ready}
          w={{ base: "100%", sm: "14rem" }}
          data={[
            { value: "previous", label: t("previousPeriod") },
            { value: "average", label: t("reports:historicalAverage") },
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
          disabled={!session.ready}
          w={{ base: "100%", sm: "14rem" }}
          allowDeselect={false}
          description={
            display.units.includes("annualAverage")
              ? undefined
              : t("reports:annualRequiresTwo")
          }
          data={display.units.map((value) => ({
            value,
            label: display.labels[value],
          }))}
          value={display.unit}
          onChange={(value) => {
            const unit = display.units.find((unit) => value === unit);
            const span = display.overview.multiYear?.requestedYears;
            if (unit && span) session.setShowAs(span, unit);
          }}
        />
      )}
      <PeriodFilterAction {...period} />
    </Flex>
  );
}
