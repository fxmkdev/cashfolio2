import {
  CASH_TRANSIT_ACCOUNT_PREFIX,
  type FundDetailQuery,
} from "../../shared/reporting/flow-of-funds";
import {
  isSupportedPeriodValue,
  normalizePeriodValue,
} from "../../shared/reporting/period";
import { isChosenComparison } from "../../shared/reporting/comparison-calendar";
import { normalizeUserLocaleInput } from "../../user-locale";
import {
  assertRecord,
  requireEnumField,
  requireNumberField,
  requireStringField,
} from "../input-validation";
import {
  readAccountBookInput,
  type PeriodReadRequest,
} from "../read-input-validation";
import { VIRTUAL_TRANSFER_CLEARING_ACCOUNT_PREFIX } from "./reconciliation/period-gain-loss-reconciliation-shared";

export type PeriodOverviewRequest = PeriodReadRequest & { locale?: unknown };

export function readPeriodInput(data: unknown) {
  assertRecord(data);
  return {
    ...readAccountBookInput(data),
    period: normalizePeriodValue(data.period),
  };
}

export function readBreakdownComparisonInput(data: unknown) {
  assertRecord(data);
  return {
    ...readPeriodInput(data),
    mode: isChosenComparison(data.mode)
      ? data.mode
      : requireEnumField(data, "mode", ["previous", "average"]),
  };
}

export function readPeriodOverviewInput(data: unknown) {
  assertRecord(data);
  return {
    ...readPeriodInput(data),
    locale: normalizeUserLocaleInput(data.locale),
  };
}

function readReportAccountId(data: Record<string, unknown>): string {
  const { accountId } = data;
  if (
    typeof accountId !== "string" ||
    !accountId.startsWith(VIRTUAL_TRANSFER_CLEARING_ACCOUNT_PREFIX)
  ) {
    return requireStringField(data, "accountId");
  }

  // Symbols can contain colons. Only the final separator precedes the trade currency.
  const key = accountId.slice(VIRTUAL_TRANSFER_CLEARING_ACCOUNT_PREFIX.length);
  const separator = key.lastIndexOf(":");
  if (separator < 1) {
    throw new Error("Invalid transfer clearing account ID.");
  }
  const prefix = key.slice(0, separator);
  const code = key.slice(separator + 1);
  if (prefix === "currency") {
    requireStringField({ currency: code }, "currency");
  } else if (prefix === "crypto") {
    requireStringField({ cryptocurrency: code }, "cryptocurrency");
  } else if (prefix.startsWith("security:")) {
    requireStringField({ symbol: prefix.slice("security:".length) }, "symbol");
    requireStringField({ tradeCurrency: code }, "tradeCurrency");
  } else {
    throw new Error("Invalid transfer clearing account ID.");
  }
  return accountId;
}

export function readGainLossReconciliationInput(data: unknown) {
  assertRecord(data);
  return {
    ...readPeriodOverviewInput(data),
    accountId: readReportAccountId(data),
  };
}

export function readFundDetailInput(data: unknown): FundDetailQuery {
  const message = "Invalid flow detail request.";
  assertRecord(data, message);
  const { accountBookId } = readAccountBookInput(data);
  const kind = requireEnumField(
    data,
    "kind",
    ["source", "valuation", "clearing"],
    message,
  );
  const page = requireNumberField(data, "page");
  if (
    !isSupportedPeriodValue(data.period) ||
    (data.direction !== undefined && kind !== "source") ||
    !Number.isSafeInteger(page) ||
    page < 0
  ) {
    throw new Error(message);
  }
  const scope = requireEnumField(data, "scope", ["all", "cash"], message);
  const accountId = readReportAccountId(data);
  if (
    scope === "cash" &&
    kind === "clearing" &&
    accountId.startsWith(CASH_TRANSIT_ACCOUNT_PREFIX)
  ) {
    const currency = accountId.slice(CASH_TRANSIT_ACCOUNT_PREFIX.length);
    requireStringField({ currency }, "currency");
  }
  return {
    accountBookId,
    accountId,
    revision: requireStringField(data, "revision"),
    period: data.period,
    scope,
    kind,
    direction:
      data.direction === undefined
        ? undefined
        : requireEnumField(data, "direction", ["inflows", "outflows"], message),
    page,
  };
}
