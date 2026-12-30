import { getSelectedExplicitPeriodValue } from "@/shared/reporting/period";
import { useReportLabels } from "@/hooks/use-report-labels";
import { localizedOverview } from "./-localized-overview";
import type { LoadFundTransactions } from "@/shared/reporting/flow-of-funds";
import type { LoadBreakdownComparisons } from "./-breakdown/-use-breakdown-comparisons";
import type { LoadBreakdownAverages } from "./-breakdown/-use-breakdown-averages";
import { FlowOfFundsCard } from "./-flow-of-funds/card";
import {
  Button,
  Group,
  Flex,
  Select,
  Stack,
  Text,
  Title,
  useComputedColorScheme,
  useMantineTheme,
} from "@mantine/core";
import { ReportAnalysisSection } from "./-analysis-section";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useHistoryView } from "./-history/use-history-view";
import { summaryComparisons } from "./-summary-comparisons";
import { ReportHistoryCard } from "./-history/card";
import type { LoadReportHistory } from "./-history/use-report-history";
import { ensureChartModulesRegistered } from "@/ag-chart-modules";
import { PeriodFilterAction } from "@/components/period-filter/period-filter-action";
import { ComparisonSubtitle } from "./-comparison-subtitle";
import {
  TopPageHeader,
  type TopPageHeaderProps,
} from "@/components/layout/top-page-header";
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
import {
  useReportPageSessionState,
  isComparisonMode,
  type ComparisonMode,
} from "./-selector/-page-session-state";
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
  loadBreakdownComparisons?: LoadBreakdownComparisons;
  loadBreakdownAverages?: LoadBreakdownAverages;
  onFundTransaction?: (id: string, date: string) => void;
  onPeriodChange: (nextPeriodValue: string) => void;
  onBreakdownAccountDoubleClick: (accountId: string, period?: string) => void;
  onGainLossUnitAccountDoubleClick?: (accountId: string) => void;
};

function ReportHeaderAndSummary({
  header,
  netWorthReconciliation = null,
  comparison,
  accountBookId,
  overview,
  loadHistory,
  colors,
  currencyFormatter,
  userLocale,
}: Pick<
  ReportPageViewProps,
  "accountBookId" | "overview" | "loadHistory" | "netWorthReconciliation"
> & {
  header: TopPageHeaderProps;
  comparison: ComparisonMode;
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
  userLocale: UserLocale;
}) {
  const { t } = useTranslation("reports");

  const history = useHistoryView(
    { accountBookId, overview, loadHistory, locale: userLocale },
    comparison,
  );
  const { showHistory, bookComparison, view, onChange: setView } = history;
  const { loading, error, data, retry } = bookComparison;
  const showComparison = comparison !== "off" && !!loadHistory;
  const stale = data === null;
  const comparisons =
    showComparison && !loading && !error && !stale
      ? summaryComparisons(
          overview,
          comparison,
          data?.points ?? [],
          currencyFormatter,
          t,
        )
      : undefined;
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
      <TopPageHeader
        {...header}
        description={
          comparisons && <ComparisonSubtitle comparisons={comparisons} />
        }
      />
      <Stack gap="lg" mb="lg">
        <PeriodNetWorthReconciliationWarning
          reconciliation={netWorthReconciliation}
          currencyFormatter={currencyFormatter}
        />
        {showComparison && loading && (
          <Text role="status" size="sm" c="dimmed" ta="center">
            {t("reports:loadingComparison")}
          </Text>
        )}
        {showComparison && (error || stale) && (
          <Group justify="center">
            <Text role="alert" size="sm">
              {stale ? t("reports:comparisonStale") : error}
            </Text>
            <Button
              variant="light"
              size="xs"
              onClick={stale ? () => window.location.reload() : retry}
            >
              {stale ? t("reports:reload") : t("reports:retry")}
            </Button>
          </Group>
        )}
        <PeriodStatsCardsSection
          comparisons={comparisons}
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
          incompleteComparison={comparisons?.incomplete}
        />

        {showHistory ? (
          <ReportHistoryCard
            overview={overview}
            colors={colors}
            currencyFormatter={currencyFormatter}
            locale={userLocale}
            history={history}
          />
        ) : null}
      </Stack>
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
  loadBreakdownComparisons,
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
  const multiYear = overview.multiYear;
  const noCompleteYears = multiYear?.yearCount === 0;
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
  const header = {
    heading: (
      <Title order={2}>{periodFilterActionProps.selectedPeriodLabel}</Title>
    ),
    actions: (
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
          value={selectedGrouping}
          allowDeselect={false}
          onChange={(value) => {
            if (isReportingGrouping(value)) setSelectedGrouping(value);
          }}
        />
        {!multiYear && (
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
        <PeriodFilterAction {...periodFilterActionProps} />
      </Flex>
    ),
  };
  const hasReport = !noCompleteYears && overview.selectedPeriodLabel !== null;
  return (
    <PageShell>
      {!hasReport ? (
        <>
          <TopPageHeader {...header} />
          {!noCompleteYears && <Text c="dimmed">{t("noClosedMonths")}</Text>}
        </>
      ) : (
        <>
          <ReportHeaderAndSummary
            header={header}
            netWorthReconciliation={netWorthReconciliation}
            comparison={
              !multiYear && session.ready ? session.comparison : "off"
            }
            key={accountBookId}
            accountBookId={accountBookId}
            overview={source}
            loadHistory={multiYear ? undefined : loadHistory}
            colors={colors}
            currencyFormatter={currencyFormatter}
            userLocale={userLocale}
          />

          <Stack gap="lg">
            <ReportAnalysisSection
              {...{
                ...(!multiYear && {
                  loadBreakdownAverages,
                  loadBreakdownComparisons,
                }),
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
              period={
                multiYear
                  ? getSelectedExplicitPeriodValue(overview)
                  : overview.selectedPeriodValue
              }
              totalsPeriod={
                multiYear
                  ? (overview.selectedPeriodLabel ?? undefined)
                  : undefined
              }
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
        </>
      )}

      {selectedPeriodValue !== overview.selectedPeriodValue ? (
        <Text c="dimmed" mt="sm" size="xs">
          {t("reports:nearest")}
        </Text>
      ) : null}
    </PageShell>
  );
}
