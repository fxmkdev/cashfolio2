import { parseLifetimePeriod } from "../../../shared/reporting/lifetime-period";
import { assertRecord, requireStringField } from "../../input-validation";
import { parseExplicitPeriodSelectionFromUnknown } from "../../../shared/reporting/period";
import {
  isChosenComparison,
  type ChosenComparison,
} from "../../../shared/reporting/comparison-calendar";
import { COMPARISON_MONTHS } from "../../../shared/reporting/comparison-periods";
import { COMPARISON_YEARS } from "../../../shared/reporting/yearly-comparisons";
import { readAccountBookInput } from "../../read-input-validation";
import {
  readHistoryPageSize,
  type HistoryGranularity,
} from "../../../shared/reporting/history-window-policy";
import {
  isHistoryScopedMetric,
  parseHistoryScopeSelection,
  type HistoryScopeSelection,
  type HistoryScopedMetric,
} from "../../../shared/reporting/history-scope";
import {
  normalizeUserLocaleInput,
  type UserLocale,
} from "../../../user-locale";

export type HistoryInput = {
  lifetimePeriod?: string;
  annualReport?: boolean;
  includeValuation?: boolean;
  breakdown?: true;
  overviewRevision?: string;
  comparisonPeriod?: string;
  contextYearOffset?: number;
  comparisonMode?: ChosenComparison;
  before?: string;
  pageSize: number;
  accountBookId: string;
  granularity: HistoryGranularity;
  scopedMetric?: HistoryScopedMetric;
  cashFlowScope: HistoryScopeSelection;
  incomeScope: HistoryScopeSelection;
  expenseScope: HistoryScopeSelection;
  gainLossScope: HistoryScopeSelection;
  netWorthScope: HistoryScopeSelection;
  locale: UserLocale;
};

function readHistoryCursor(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > 7)
    throw new Error("Invalid History cursor.");
  return value;
}

function parseHistoryGranularity(value: unknown): HistoryGranularity {
  if (value === "month" || value === "year") return value;
  throw new Response("Invalid history granularity. Use month or year.", {
    status: 400,
  });
}

function parseOptionalHistoryScopedMetric(
  value: unknown,
): HistoryScopedMetric | undefined {
  return isHistoryScopedMetric(value) ? value : undefined;
}

function parseHistoryScopeSelectionOrDefault(
  value: unknown,
): HistoryScopeSelection {
  return parseHistoryScopeSelection(value) ?? "total";
}

function isBreakdownParent(value: unknown) {
  if (value === undefined || value === "total") return true;
  return parseHistoryScopeSelection(value)?.startsWith("group:");
}

export function validateHistoryInput(data: unknown): HistoryInput {
  assertRecord(data);
  const book = readAccountBookInput(data);
  const granularity = parseHistoryGranularity(data.granularity);
  const comparison = parseExplicitPeriodSelectionFromUnknown(
    data.comparisonPeriod,
  );
  const mode = data.comparisonMode;
  const offset = data.contextYearOffset;
  if (
    offset !== undefined &&
    (typeof offset !== "number" ||
      !Number.isInteger(offset) ||
      offset < COMPARISON_YEARS ||
      !comparison ||
      (comparison.granularity !== "year" &&
        comparison.granularity !== "rolling") ||
      mode !== undefined ||
      data.includeValuation !== true ||
      typeof data.pageSize !== "number" ||
      data.pageSize > COMPARISON_YEARS ||
      comparison.year - offset - data.pageSize < 1000)
  )
    throw new Error("Invalid History context window.");
  if (data.includeValuation !== undefined && data.includeValuation !== true)
    throw new Error("Invalid History valuation request.");
  if (
    mode !== undefined &&
    (!isChosenComparison(mode) || !comparison || data.pageSize !== 1)
  )
    throw new Error("Invalid History comparison mode.");
  if (
    data.comparisonPeriod !== undefined &&
    (!comparison ||
      data.before !== undefined ||
      (comparison.granularity === "multi-year"
        ? "lifetime" in comparison ||
          granularity !== "year" ||
          data.pageSize !== 1
        : comparison.granularity === "month"
          ? granularity !== "month" ||
            (data.pageSize !== 1 && data.pageSize !== COMPARISON_MONTHS)
          : granularity !== "year" ||
            (!mode &&
              offset === undefined &&
              data.pageSize !== COMPARISON_YEARS)))
  )
    throw new Error("Invalid History comparison period.");
  if (
    data.annualReport !== undefined &&
    (data.annualReport !== true ||
      (granularity !== "year" && !data.lifetimePeriod) ||
      !data.before ||
      comparison)
  )
    throw new Error("Invalid annual report window.");
  if (
    data.lifetimePeriod !== undefined &&
    (data.annualReport !== true ||
      typeof data.lifetimePeriod !== "string" ||
      !parseLifetimePeriod(data.lifetimePeriod))
  )
    throw new Error("Invalid lifetime History period.");
  if (
    data.breakdown !== undefined &&
    (data.breakdown !== true ||
      comparison ||
      !(data.includeValuation || data.annualReport) ||
      (data.scopedMetric !== "income" && data.scopedMetric !== "expenses") ||
      !isBreakdownParent(
        data.scopedMetric === "income" ? data.incomeScope : data.expenseScope,
      ))
  )
    throw new Error("Invalid History breakdown.");
  return {
    ...book,
    ...(data.breakdown === true && { breakdown: true }),
    ...(data.includeValuation === true && { includeValuation: true }),
    ...(data.lifetimePeriod && { lifetimePeriod: data.lifetimePeriod }),
    ...(data.annualReport === true && {
      annualReport: true,
      overviewRevision: requireStringField(data, "overviewRevision"),
    }),
    comparisonPeriod: comparison?.value,
    ...(offset !== undefined && { contextYearOffset: offset }),
    ...(mode && { comparisonMode: mode }),
    before: readHistoryCursor(data.before),
    granularity,
    pageSize: readHistoryPageSize(data.pageSize, granularity),
    scopedMetric: parseOptionalHistoryScopedMetric(data.scopedMetric),
    cashFlowScope: parseHistoryScopeSelectionOrDefault(data.cashFlowScope),
    incomeScope: parseHistoryScopeSelectionOrDefault(data.incomeScope),
    expenseScope: parseHistoryScopeSelectionOrDefault(data.expenseScope),
    gainLossScope: parseHistoryScopeSelectionOrDefault(data.gainLossScope),
    netWorthScope: parseHistoryScopeSelectionOrDefault(data.netWorthScope),
    locale: normalizeUserLocaleInput(data.locale),
  };
}
