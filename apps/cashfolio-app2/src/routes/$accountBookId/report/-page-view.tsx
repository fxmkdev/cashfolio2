import { useReportLabels } from "@/hooks/use-report-labels";
import { localizedOverview } from "./-localized-overview";
import type { LoadFundTransactions } from "@/shared/reporting/flow-of-funds";
import type { LoadBreakdownAverages } from "./-breakdown/-use-breakdown-averages";
import { FlowOfFundsCard } from "./-flow-of-funds/card";
import {
  Flex,
  Select,
  Stack,
  Text,
  Title,
  useComputedColorScheme,
  useMantineTheme,
} from "@mantine/core";
import { ReportAnalysisSection } from "./-analysis-section";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { DEFAULT_HISTORY_METRIC } from "@/shared/reporting/history-metric";
import { ReportHistoryCard, type ReportHistoryView } from "./-history/card";
import type { LoadReportHistory } from "./-history/use-report-history";
import { ensureChartModulesRegistered } from "@/ag-chart-modules";
import { PeriodFilterAction } from "@/components/period-filter/period-filter-action";
import { TopPageHeader } from "@/components/layout/top-page-header";
import { PageShell } from "@/components/layout/page-shell";
import type { getPeriodOverview } from "@/server/period";
import type { UserLocale } from "@/user-locale";
import {
  getDashboardChartThemeColors,
  type DashboardChartThemeColors,
} from "@/components/charts/dashboard-chart-theme";
import {
  createDisplayNumberFormatter,
  getCurrencyDecimals,
} from "@/shared/units/unit-format";
import { useUserLocale } from "@/user-locale-context";
import { useHydrated } from "@/hooks/use-hydrated";
import { buildReportPageStats } from "./-report-page-stats";
import type { NetWorthReconciliationModel } from "./-net-worth/-net-worth-reconciliation";
import {
  PeriodNetWorthReconciliationWarning,
  PeriodSkippedValuationWarning,
} from "./-page-warning";
import { PeriodStatsCardsSection } from "./-period-stats-cards";
import { useReportPageSessionState } from "./-selector/-page-session-state";
import { useReportPeriodFilterActionProps } from "./-selector/-period-filter-action-props";
import {
  isReportingGrouping,
  reportingGroupingOptions,
} from "@/shared/reporting/reporting-grouping";

ensureChartModulesRegistered();

type PeriodOverview = Awaited<ReturnType<typeof getPeriodOverview>>;

export type ReportPageViewProps = {
  accountBookId: string;
  overview: PeriodOverview;
  selectedPeriodValue: string;
  netWorthReconciliation?: NetWorthReconciliationModel | null;
  loadHistory?: LoadReportHistory;
  loadFundTransactions?: LoadFundTransactions;
  loadBreakdownAverages?: LoadBreakdownAverages;
  onFundTransaction?: (id: string, date: string) => void;
  onPeriodChange: (nextPeriodValue: string) => void;
  onBreakdownAccountDoubleClick: (accountId: string) => void;
  onGainLossUnitAccountDoubleClick?: (accountId: string) => void;
};

function ReportSummary({
  accountBookId,
  overview,
  loadHistory,
  colors,
  currencyFormatter,
  userLocale,
}: Pick<ReportPageViewProps, "accountBookId" | "overview" | "loadHistory"> & {
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
  userLocale: UserLocale;
}) {
  const { t } = useTranslation("reports");

  const [view, setView] = useState<ReportHistoryView>({
    metric: DEFAULT_HISTORY_METRIC,
    scope: "total",
  });
  // Clear the notice even when navigating through a month without History.
  if (
    view.resetForPeriod &&
    view.resetForPeriod !== overview.selectedPeriodValue
  ) {
    setView({ metric: view.metric, scope: "total" });
  }
  const showHistory =
    overview.selectedGranularity !== "month" && loadHistory !== undefined;
  const savingsRateFormatter = useMemo(
    () =>
      new Intl.NumberFormat(userLocale, {
        style: "percent",
        minimumFractionDigits: 0,
        maximumFractionDigits: 1,
      }),
    [userLocale],
  );

  const { statCards, endOfPeriodStatCards } = buildReportPageStats(
    {
      overview,
      currencyFormatter,
      savingsRateFormatter,
    },
    t,
  );

  return (
    <>
      <PeriodStatsCardsSection
        selection={
          showHistory
            ? {
                metric: view.metric,
                onChange: (metric) => setView({ metric, scope: "total" }),
              }
            : undefined
        }
        statCards={statCards}
        endOfPeriodStatCards={endOfPeriodStatCards}
      />
      <PeriodSkippedValuationWarning
        skippedBookingsCount={overview.skippedBookingsCount}
      />

      {showHistory ? (
        <ReportHistoryCard
          accountBookId={accountBookId}
          overview={overview}
          loadHistory={loadHistory}
          view={view}
          onChange={setView}
          colors={colors}
          currencyFormatter={currencyFormatter}
          locale={userLocale}
        />
      ) : null}
    </>
  );
}

export function ReportPageView({
  accountBookId,
  overview: source,
  selectedPeriodValue,
  netWorthReconciliation = null,
  loadHistory,
  loadFundTransactions,
  loadBreakdownAverages,
  onFundTransaction,
  onPeriodChange,
  onBreakdownAccountDoubleClick,
  onGainLossUnitAccountDoubleClick,
}: ReportPageViewProps) {
  const { t } = useTranslation("calendar");
  const labels = useReportLabels();
  const overview = useMemo(
    () => localizedOverview(source, labels),
    [source, labels],
  );
  const isHydrated = useHydrated();
  const userLocale = useUserLocale();
  const session = useReportPageSessionState(accountBookId);
  const { selectedGrouping, setSelectedGrouping } = session;
  const theme = useMantineTheme();
  const isDarkMode = useComputedColorScheme() === "dark";
  const colors = useMemo(
    () => getDashboardChartThemeColors({ theme, isDarkMode }),
    [theme, isDarkMode],
  );
  const waterfallPalette = useMemo(
    () => ({
      positive: isDarkMode ? theme.colors.green[5] : theme.colors.green[6],
      negative: isDarkMode ? theme.colors.red[5] : theme.colors.red[6],
      total: isDarkMode ? theme.colors.blue[4] : theme.colors.blue[6],
    }),
    [isDarkMode, theme],
  );

  const currencyFormatter = useMemo(
    () =>
      createDisplayNumberFormatter({
        locale: userLocale,
        style: "currency",
        currency: overview.referenceCurrency,
        decimals: getCurrencyDecimals(overview.referenceCurrency),
      }),
    [overview.referenceCurrency, userLocale],
  );
  const referenceCurrencyDisplayDecimals = useMemo(
    () => getCurrencyDecimals(overview.referenceCurrency),
    [overview.referenceCurrency],
  );

  const percentageFormatter = useMemo(
    () =>
      new Intl.NumberFormat(userLocale, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    [userLocale],
  );
  const periodFilterActionProps = useReportPeriodFilterActionProps({
    overview,
    onPeriodChange,
  });
  return (
    <PageShell>
      <TopPageHeader
        heading={
          <Title order={2}>{periodFilterActionProps.selectedPeriodLabel}</Title>
        }
        actions={
          <Flex
            gap="sm"
            direction={{ base: "column", sm: "row" }}
            align={{ base: "stretch", sm: "flex-end" }}
            w={{ base: "100%", sm: "auto" }}
          >
            <Select
              label={t("reports:groupBy")}
              disabled={!isHydrated}
              w={{ base: "100%", sm: "13rem" }}
              data={reportingGroupingOptions(t)}
              value={selectedGrouping}
              allowDeselect={false}
              onChange={(value) => {
                if (isReportingGrouping(value)) setSelectedGrouping(value);
              }}
            />
            <PeriodFilterAction {...periodFilterActionProps} />
          </Flex>
        }
      />

      {periodFilterActionProps.noClosedMonths ? (
        <Text c="dimmed">{t("noClosedMonths")}</Text>
      ) : (
        <Stack gap="lg">
          <PeriodNetWorthReconciliationWarning
            reconciliation={netWorthReconciliation}
            currencyFormatter={currencyFormatter}
          />

          <ReportSummary
            key={accountBookId}
            accountBookId={accountBookId}
            overview={source}
            loadHistory={loadHistory}
            colors={colors}
            currencyFormatter={currencyFormatter}
            userLocale={userLocale}
          />

          <ReportAnalysisSection
            {...{
              loadBreakdownAverages,
              accountBookId,
              overview,
              session,
              currencyFormatter,
              percentageFormatter,
              referenceCurrencyDisplayDecimals,
              userLocale,
              colors,
              waterfallPalette,
              onBreakdownAccountDoubleClick,
              onGainLossUnitAccountDoubleClick,
            }}
          />

          <FlowOfFundsCard
            key={[
              accountBookId,
              overview.periodDateRange.from,
              overview.periodDateRange.to,
              overview.flowOfFunds.revision,
            ].join(":")}
            accountBookId={accountBookId}
            period={overview.selectedPeriodValue}
            funds={overview.flowOfFunds}
            hasCash={overview.hasCashAccounts}
            currency={overview.referenceCurrency}
            grouping={selectedGrouping}
            colors={colors}
            violet={theme.colors.violet[isDarkMode ? 4 : 6]}
            format={currencyFormatter}
            onLedger={onBreakdownAccountDoubleClick}
            onValuation={onGainLossUnitAccountDoubleClick}
            load={loadFundTransactions}
            onTransaction={onFundTransaction}
          />
        </Stack>
      )}

      {selectedPeriodValue !== overview.selectedPeriodValue ? (
        <Text c="dimmed" mt="sm" size="xs">
          {t("reports:nearest")}
        </Text>
      ) : null}
    </PageShell>
  );
}
