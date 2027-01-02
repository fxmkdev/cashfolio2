import Decimal from "decimal.js";
import { isReportingGrouping } from "../../../shared/reporting/reporting-grouping";
import { moneyIsFinite, type Money } from "../../../shared/money";
import {
  isHistoryScopeSelection,
  type HistoryScopeOption,
} from "../../../shared/reporting/history-scope";
import type { PeriodHistoryPointMetrics } from "../history/period-history-point-metrics-types";

function isHistoryScopeOption(value: unknown): value is HistoryScopeOption {
  if (typeof value !== "object" || value == null) {
    return false;
  }

  const option = value as Partial<HistoryScopeOption>;
  return (
    isHistoryScopeSelection(option.value) &&
    typeof option.label === "string" &&
    (option.grouping === undefined || isReportingGrouping(option.grouping)) &&
    (!option.value?.startsWith("gain-loss-account:") ||
      (typeof option.accountId === "string" &&
        option.value === `gain-loss-account:${option.accountId}`)) &&
    (option.legacyValues === undefined ||
      (Array.isArray(option.legacyValues) &&
        option.legacyValues.every((value) => typeof value === "string"))) &&
    (option.kind === "total" ||
      option.kind === "group" ||
      option.kind === "account" ||
      option.kind === "gainLoss")
  );
}

function isHistoryScopeOptionArray(
  value: unknown,
): value is HistoryScopeOption[] {
  return Array.isArray(value) && value.every(isHistoryScopeOption);
}

function isCachedMoney(value: unknown): value is Money {
  return Decimal.isDecimal(value) && moneyIsFinite(value as Money);
}

export function isHistoryMetricsCacheEntry(
  value: unknown,
): value is PeriodHistoryPointMetrics {
  if (typeof value !== "object" || value == null) {
    return false;
  }

  const record = value as Partial<PeriodHistoryPointMetrics>;
  return (
    // Retry must recalculate incomplete points, even if a stale entry
    // survived in Redis. Both batch hits and the second read use this guard.
    (record.incomplete === undefined ||
      (record.incomplete?.balances === false &&
        record.incomplete.flows === false)) &&
    (record.valuation === undefined ||
      (typeof record.valuation === "object" &&
        record.valuation !== null &&
        !Array.isArray(record.valuation) &&
        Object.keys(record.valuation).length === 0)) &&
    (record.children === undefined ||
      (Array.isArray(record.children) &&
        record.children.every(
          (child) =>
            child &&
            isHistoryScopeOption(child.option) &&
            !child.issue &&
            typeof child.amount === "string" &&
            moneyIsFinite(child.amount),
        ))) &&
    isCachedMoney(record.totalReturn) &&
    isCachedMoney(record.savings) &&
    isCachedMoney(record.cashFlow) &&
    isCachedMoney(record.income) &&
    isCachedMoney(record.expenses) &&
    isCachedMoney(record.gainsLosses) &&
    isCachedMoney(record.assets) &&
    isCachedMoney(record.liabilities) &&
    isCachedMoney(record.netWorth) &&
    typeof record.scopeOptions === "object" &&
    record.scopeOptions != null &&
    isHistoryScopeOptionArray(record.scopeOptions.cashFlow) &&
    isHistoryScopeOptionArray(record.scopeOptions.income) &&
    isHistoryScopeOptionArray(record.scopeOptions.expenses) &&
    isHistoryScopeOptionArray(record.scopeOptions.gainsLosses) &&
    isHistoryScopeOptionArray(record.scopeOptions.netWorth) &&
    (record.scopedMetricValue === undefined ||
      isCachedMoney(record.scopedMetricValue))
  );
}
