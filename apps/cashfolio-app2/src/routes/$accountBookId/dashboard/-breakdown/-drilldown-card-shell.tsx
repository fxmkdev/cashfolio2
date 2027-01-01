import { useTranslation } from "react-i18next";
import type { MouseEventHandler } from "react";
import type { BreakdownMetric } from "./-history-destinations";
import { useChartHistory } from "./-chart-history";
import {
  Alert,
  Breadcrumbs,
  Button,
  Card,
  Group,
  Stack,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { IconAlertTriangle, IconArrowUp } from "@tabler/icons-react";
import { LocalizedChart } from "@/components/charts/localized-chart";
import type { ReactNode } from "react";
import type { PeriodBreakdownChartOptions } from "./-breakdown-chart-options";
import type { BreakdownBreadcrumb } from "./-breakdown-drill";
import classes from "../-page-view.module.css";

type DrilldownCardShellProps = {
  section: "allocation" | "breakdown" | "gains";
  historyMetric: BreakdownMetric;
  title: string;
  subtitle: string;
  currentAmount?: ReactNode;
  breadcrumbs: BreakdownBreadcrumb[];
  clampedPath: string[];
  hasAmountDiscrepancy: boolean;
  hasData: boolean;
  emptyMessage: string;
  displayMode: "chart" | "table";
  chartKey?: ReactNode;
  chartOptions?: PeriodBreakdownChartOptions;
  tableContent?: ReactNode;
  chartContainerTestId?: string;
  tableContainerTestId?: string;
  onDrillPathChange: (nextPath: string[]) => void;
  onChartContainerDoubleClick?: MouseEventHandler<HTMLDivElement> | null;
  showDrillControls?: boolean;
  headerControls?: ReactNode;
  footer?: ReactNode;
  drillHint?: string;
};

export function DrilldownCardShell({
  section,
  historyMetric,
  title,
  subtitle,
  breadcrumbs,
  currentAmount,
  clampedPath,
  hasAmountDiscrepancy,
  hasData,
  emptyMessage,
  displayMode,
  chartKey,
  chartOptions,
  tableContent,
  chartContainerTestId,
  tableContainerTestId,
  onDrillPathChange,
  onChartContainerDoubleClick,
  showDrillControls = true,
  headerControls,
  footer,
  drillHint,
}: DrilldownCardShellProps) {
  const { t } = useTranslation("reports");
  const { chart, control } = useChartHistory(
    historyMetric,
    clampedPath.at(-1) ?? "total",
    hasData && displayMode === "chart" ? chartOptions : undefined,
  );

  return (
    <Card withBorder radius="md" p="md" data-report-section={section}>
      <Stack gap="sm">
        <Group justify="space-between" align="center">
          <Title order={4}>{title}</Title>
          {headerControls}
        </Group>

        <Text c="dimmed" size="sm">
          {subtitle}
        </Text>

        {showDrillControls ? (
          <Group
            justify="space-between"
            align="center"
            gap="xs"
            className={classes.breakdownContextRow}
          >
            <Group gap="xs" wrap="wrap">
              <Button
                variant="default"
                size="compact-sm"
                leftSection={<IconArrowUp size={14} />}
                disabled={clampedPath.length === 0}
                onClick={() => {
                  onDrillPathChange(
                    clampedPath.slice(0, clampedPath.length - 1),
                  );
                }}
              >
                {t("reports:up")}
              </Button>

              <Breadcrumbs>
                {breadcrumbs.map((breadcrumb, breadcrumbIndex) => {
                  const isCurrent = breadcrumbIndex === breadcrumbs.length - 1;
                  const nextPath =
                    breadcrumb.id == null
                      ? []
                      : clampedPath.slice(0, breadcrumbIndex);

                  if (isCurrent) {
                    return (
                      <Text
                        key={breadcrumb.id ?? "root"}
                        fw={600}
                        fz="sm"
                        lh="inherit"
                      >
                        {breadcrumb.label}
                      </Text>
                    );
                  }

                  return (
                    <UnstyledButton
                      key={breadcrumb.id ?? "root"}
                      className={classes.breadcrumbButton}
                      onClick={() => {
                        onDrillPathChange(nextPath);
                      }}
                    >
                      <Text fz="sm" c="blue.7" lh="inherit">
                        {breadcrumb.label}
                      </Text>
                    </UnstyledButton>
                  );
                })}
              </Breadcrumbs>
              {currentAmount}
            </Group>

            <Text c="dimmed" size="xs">
              {drillHint ?? t("reports:drillGroup")}
            </Text>
          </Group>
        ) : null}

        {control}
        {hasAmountDiscrepancy ? (
          <Alert
            variant="light"
            color="yellow"
            icon={<IconAlertTriangle size={16} />}
            title={t("reports:adjustedTotals")}
          >
            {t("reports:adjustedHelp")}
          </Alert>
        ) : null}

        {hasData && displayMode === "chart" && chartKey}
        {hasData ? (
          displayMode === "chart" ? (
            <div
              className={`${classes.chartContainer} ${classes.chartViewport}`}
              data-testid={chartContainerTestId}
              onDoubleClick={onChartContainerDoubleClick ?? undefined}
            >
              {chart ? <LocalizedChart options={chart} /> : null}
            </div>
          ) : (
            <div
              className={classes.chartContainer}
              data-testid={tableContainerTestId}
            >
              {tableContent}
            </div>
          )
        ) : (
          <Text c="dimmed" mt="md">
            {emptyMessage}
          </Text>
        )}
      </Stack>
      {footer}
    </Card>
  );
}
