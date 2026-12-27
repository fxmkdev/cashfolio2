import {
  DEFAULT_HISTORY_METRIC,
  type HistoryMetric,
} from "@/shared/reporting/history-metric";
import {
  DEFAULT_HISTORY_SCOPE,
  DEFAULT_HISTORY_MODE,
  parseHistorySearch,
  getHistoryMetric,
  getHistoryMode,
  getHistoryScopeForMetric,
  type HistorySearch,
  type HistoryPeriodMode,
  type HistoryViewSelection,
} from "./-page-types";
import {
  isHistoryScopedMetric,
  type HistoryScopeSelection,
  type HistoryScopedMetric,
} from "@/shared/reporting/history-scope";

type HistoryNavigationSearch = Record<string, unknown>;

export function buildHistoryRestoreNavigation(args: {
  search: HistorySearch;
  previousSearch: HistorySearch;
}) {
  const { search, previousSearch } = args;
  const metrics = [
    "cashFlow",
    "income",
    "expenses",
    "gainsLosses",
    "netWorth",
  ] as const;
  if (
    getHistoryMode(search) === getHistoryMode(previousSearch) &&
    getHistoryMetric(search) === getHistoryMetric(previousSearch) &&
    metrics.every(
      (metric) =>
        getHistoryScopeForMetric({ search, metric }) ===
        getHistoryScopeForMetric({ search: previousSearch, metric }),
    )
  )
    return undefined;
  return { replace: true, search: previousSearch } as const;
}

export function buildHistoryScopeNormalization(args: {
  search: HistorySearch;
  scopeSelection: Record<HistoryScopedMetric, HistoryScopeSelection>;
}) {
  const { search, scopeSelection } = args;
  if (
    (Object.keys(scopeSelection) as HistoryScopedMetric[]).every(
      (metric) =>
        getHistoryScopeForMetric({ search, metric }) === scopeSelection[metric],
    )
  )
    return undefined;
  return buildHistorySearchNavigation({
    mode: getHistoryMode(search),
    metric: getHistoryMetric(search),
    cashFlowScope: scopeSelection.cashFlow,
    incomeScope: scopeSelection.income,
    expenseScope: scopeSelection.expenses,
    gainLossScope: scopeSelection.gainsLosses,
    netWorthScope: scopeSelection.netWorth,
  });
}

export function buildHistoryLegacySearchNavigation(
  search: HistoryNavigationSearch,
) {
  if (search.assetScope === undefined && search.liabilityScope === undefined)
    return undefined;
  return {
    replace: true,
    search: {
      ...parseHistorySearch(search),
      assetScope: undefined,
      liabilityScope: undefined,
    },
  } as const;
}

export function buildHistorySearchNavigation(args: {
  mode: HistoryPeriodMode;
  metric: HistoryMetric;
  cashFlowScope: HistoryScopeSelection;
  incomeScope: HistoryScopeSelection;
  expenseScope: HistoryScopeSelection;
  gainLossScope: HistoryScopeSelection;
  netWorthScope: HistoryScopeSelection;
}) {
  return {
    replace: true,
    search: (previousSearch: HistoryNavigationSearch) => ({
      ...previousSearch,
      mode: args.mode === DEFAULT_HISTORY_MODE ? undefined : args.mode,
      metric: args.metric === DEFAULT_HISTORY_METRIC ? undefined : args.metric,
      cashFlowScope:
        args.cashFlowScope === DEFAULT_HISTORY_SCOPE
          ? undefined
          : args.cashFlowScope,
      incomeScope:
        args.incomeScope === DEFAULT_HISTORY_SCOPE
          ? undefined
          : args.incomeScope,
      expenseScope:
        args.expenseScope === DEFAULT_HISTORY_SCOPE
          ? undefined
          : args.expenseScope,
      gainLossScope:
        args.gainLossScope === DEFAULT_HISTORY_SCOPE
          ? undefined
          : args.gainLossScope,
      netWorthScope:
        args.netWorthScope === DEFAULT_HISTORY_SCOPE
          ? undefined
          : args.netWorthScope,
      assetScope: undefined,
      liabilityScope: undefined,
    }),
  } as const;
}

export function buildHistoryViewNavigation(args: {
  mode: HistoryPeriodMode;
  selection: HistoryViewSelection;
  scopeSelection: Record<HistoryScopedMetric, HistoryScopeSelection>;
}) {
  const { metric, scope } = args.selection;
  const scopes = {
    ...args.scopeSelection,
    ...(isHistoryScopedMetric(metric) ? { [metric]: scope } : {}),
  };

  return buildHistorySearchNavigation({
    mode: args.mode,
    metric,
    cashFlowScope: scopes.cashFlow,
    incomeScope: scopes.income,
    expenseScope: scopes.expenses,
    gainLossScope: scopes.gainsLosses,
    netWorthScope: scopes.netWorth,
  });
}
