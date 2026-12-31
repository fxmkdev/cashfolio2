import {
  comparisonLabel,
  comparisonOptions,
} from "./-selector/-comparison-options";
import { displayRangeKey } from "./-selector/-show-as";
import { DisplayContext, useReportDisplay, useDisplay } from "./-display";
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
  Stack,
  Text,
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
import {
  ReportHeader,
  type ReportHeaderProps,
} from "./-selector/-report-header-actions";
import { useReportPosition } from "./-selector/-use-report-position";
import classes from "./-page-view.module.css";
import { ComparisonSubtitle } from "./-comparison-subtitle";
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
import { buildReportPageStats } from "./-report-page-stats";
import type { NetWorthReconciliationModel } from "./-net-worth/-net-worth-reconciliation";
import {
  PeriodNetWorthReconciliationWarning,
  PeriodSkippedValuationWarning,
} from "./-page-warning";
import { PeriodStatsCardsSection } from "./-period-stats-cards";
import {
  useReportPageSessionState,
  type ComparisonMode,
} from "./-selector/-page-session-state";
import { useReportPeriodFilterActionProps } from "./-selector/-period-filter-action-props";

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
  allowExtras,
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
  header: ReportHeaderProps;
  comparison: ComparisonMode;
  allowExtras: boolean;
  colors: DashboardChartThemeColors;
  currencyFormatter: Intl.NumberFormat;
  userLocale: UserLocale;
}) {
  const { t } = useTranslation("reports");

  const display = useDisplay();
  const history = useHistoryView(
    { accountBookId, overview, loadHistory, locale: userLocale },
    comparison,
    allowExtras,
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
          display?.divisor,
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
      display,
    },
    t,
  );

  return (
    <>
      <ReportHeader
        {...header}
        comparisonDetails={
          comparisons &&
          comparison !== "off" && (
            <ComparisonSubtitle
              comparisons={comparisons}
              selection={comparisonLabel(comparison, t, userLocale)}
            />
          )
        }
      />
      <Stack gap="lg" mb="lg">
        {display && netWorthReconciliation?.hasMismatch && (
          <Text fw={600}>{display.totals}</Text>
        )}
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
  const emptyMultiYear = multiYear?.yearCount === 0;
  const userLocale = useUserLocale();
  const session = useReportPageSessionState(accountBookId);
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
  const rangeKey = displayRangeKey(overview);
  const requested = rangeKey && session.showAs[rangeKey];
  const display = useReportDisplay(overview, requested, currencyFormatter);
  // Keep pricing evidence when displaying unscaled totals.
  const pricedDisplay =
    multiYear || display?.units.includes("monthlyAverage")
      ? display
      : undefined;
  const allowExtras =
    !multiYear && display?.unit !== "monthlyAverage" && session.ready;
  const options = useMemo(
    () => comparisonOptions(overview, session.comparison, allowExtras),
    [overview, session.comparison, allowExtras],
  );
  const comparison = session.ready ? options.mode : "off";
  const { shell, changePeriod, changeComparison } = useReportPosition(
    selectedPeriodValue,
    onPeriodChange,
    session.comparison,
    session.setComparison,
  );
  const effectiveSession = {
    ...session,
    comparison,
    setComparison: changeComparison,
  };
  const period = useReportPeriodFilterActionProps({
    overview,
    onPeriodChange: changePeriod,
  });
  const header = {
    display,
    session: effectiveSession,
    options,
    period,
  };
  // A closed calendar period before book opening still has an empty History view.
  const { from, to } = overview.periodDateRange;
  const hasReport =
    !emptyMultiYear && overview.selectedPeriodLabel !== null && from <= to;
  return (
    <DisplayContext value={pricedDisplay}>
      <PageShell
        ref={shell}
        className={classes.report}
        style={{ flex: "0 0 auto" }}
      >
        {!hasReport ? (
          <>
            <ReportHeader {...header} />
            {!emptyMultiYear && (
              <Text c="dimmed">
                {overview.selectedGranularity === "rolling"
                  ? t("noClosedMonths")
                  : t("noCompletedDays")}
              </Text>
            )}
          </>
        ) : (
          <>
            <ReportHeaderAndSummary
              header={header}
              netWorthReconciliation={netWorthReconciliation}
              allowExtras={allowExtras}
              comparison={comparison}
              key={accountBookId}
              accountBookId={accountBookId}
              overview={source}
              loadHistory={loadHistory}
              colors={colors}
              currencyFormatter={currencyFormatter}
              userLocale={userLocale}
            />

            <Stack gap="lg">
              <ReportAnalysisSection
                {...{
                  ...(allowExtras && { loadBreakdownAverages }),
                  ...(options.visible && {
                    loadBreakdownComparisons,
                  }),
                  accountBookId,
                  overview,
                  session: effectiveSession,
                  comparisonPaused: comparison !== session.comparison,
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
                  overview.selectedPeriodValue,
                  overview.periodDateRange.from,
                  overview.periodDateRange.to,
                  overview.flowOfFunds.revision,
                ].join(":")}
                accountBookId={accountBookId}
                period={
                  display
                    ? getSelectedExplicitPeriodValue(overview)
                    : overview.selectedPeriodValue
                }
                totalsPeriod={display?.range}
                funds={overview.flowOfFunds}
                hasCash={overview.hasCashAccounts}
                currency={overview.referenceCurrency}
                grouping={session.selectedGrouping}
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
    </DisplayContext>
  );
}
