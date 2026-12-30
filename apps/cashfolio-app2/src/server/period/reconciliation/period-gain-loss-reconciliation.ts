import {
  completeRead,
  stepInput,
  type ReadCursor,
} from "../../valuation/history/continuation";
import { runPriceRead } from "../../valuation/history/work.server";
import { buildPeriodLabel } from "../period-selection";
import { startReadBudget } from "../../resource-context.server";
import type { Money } from "../../../shared/money";
import { getOrLoadPeriodBaseData } from "../cache/period-base-data-cache.server";
import { loadAccountGainLossSources } from "./period-account-gain-loss-sources.server";
import { toNumericMoney } from "../../money-boundary";
import { formatUnitLabel } from "../../../shared/units/unit-label";
import { Unit } from "../../../.prisma-client/enums";
import { createServerFn } from "@tanstack/react-start";
import { ensureAuthorizedForAccountBookId } from "../../../account-books/functions.server";
import { startOfUtcDay } from "../../../shared/date";
import {
  readGainLossReconciliationInput,
  type PeriodOverviewRequest,
} from "../period-input-validation";
import { buildRealAccountReconciliation } from "./period-gain-loss-reconciliation-real-account.server";
import { VIRTUAL_TRANSFER_CLEARING_ACCOUNT_PREFIX } from "./period-gain-loss-reconciliation-shared";
import { buildTransferClearingReconciliation } from "./period-gain-loss-reconciliation-transfer-clearing.server";
import type {
  GainLossReconciliationDiagnostic,
  PeriodGainLossReconciliation,
} from "../../../shared/reporting/gain-loss-reconciliation";

type PeriodGainLossReconciliationPageData = {
  reportPeriodValue: string;
  reportPeriodLabel: string | null;
  reconciliation: PeriodGainLossReconciliation | null;
};

function sortDiagnostics(
  diagnostics: GainLossReconciliationDiagnostic[],
): GainLossReconciliationDiagnostic[] {
  return diagnostics.sort(
    (left, right) =>
      left.date.localeCompare(right.date, "en") ||
      (left.bookingId ?? "").localeCompare(right.bookingId ?? "", "en"),
  );
}

async function loadPeriodGainLossReconciliationPageData(
  data: ReturnType<typeof readGainLossReconciliationInput>,
): Promise<PeriodGainLossReconciliationPageData> {
  const baseData = await getOrLoadPeriodBaseData({
    accountBookId: data.accountBookId,
    period: data.period,
  });
  const { selection, referenceCurrency } = baseData;
  const accountBookStartDate = selection.minPeriodDate;
  const now = new Date();
  const reportPeriodValue = selection.periodValue;
  if (
    (selection.granularity === "rolling" || selection.multiYear) &&
    selection.isBeforeAccountBookStart
  ) {
    return {
      reportPeriodLabel: null,
      reportPeriodValue,
      reconciliation: null,
    };
  }
  const reportPeriodLabel = buildPeriodLabel(selection, data.locale);
  const exchangeRateByKey = new Map<string, Promise<Money | null>>();
  const sourceDetails = await loadAccountGainLossSources(
    baseData,
    data.accountId,
    exchangeRateByKey,
  );
  const realAccount = baseData.baseAssetLiabilityAccounts.find(
    (account) => account.id === data.accountId,
  );
  let details = data.accountId.startsWith(
    VIRTUAL_TRANSFER_CLEARING_ACCOUNT_PREFIX,
  )
    ? await buildTransferClearingReconciliation({
        baseData,
        accountId: data.accountId,
        exchangeRateByKey,
      })
    : await buildRealAccountReconciliation({
        baseData,
        accountId: data.accountId,
        exchangeRateByKey,
      });

  const node = sourceDetails.node;
  if (!details && (node || realAccount)) {
    const identity = realAccount?.unit
      ? realAccount
      : sourceDetails.contribution;
    if (identity) {
      const unitIdentity = {
        ...identity,
        unit: identity.unit ?? Unit.CURRENCY,
      };
      details = {
        target: {
          unit: unitIdentity.unit,
          currency: unitIdentity.currency,
          cryptocurrency: unitIdentity.cryptocurrency,
          symbol: unitIdentity.symbol,
          tradeCurrency: unitIdentity.tradeCurrency,
          accountId: data.accountId,
          accountName: node?.label ?? realAccount!.name,
          isVirtual: node?.account?.kind !== "account" && !realAccount,
          unitLabel: formatUnitLabel(unitIdentity),
        },
        summary: {
          realizedGainLoss: 0,
          unrealizedGainLoss: 0,
          totalGainLoss: 0,
        },
        realizedEvents: [],
        unrealizedOpenLots: [],
        diagnostics: [],
        skippedCount: 0,
      };
    }
  }
  if (!details) {
    return {
      reportPeriodValue,
      reportPeriodLabel,
      reconciliation: null,
    };
  }

  return {
    reportPeriodValue,
    reportPeriodLabel,
    reconciliation: {
      target: details.target,
      referenceCurrency,
      selectedPeriodValue: selection.periodValue,
      selectedPeriodLabel: reportPeriodLabel,
      selectedPeriodSpecifier: selection.periodSpecifier,
      ...(selection.multiYear && { multiYear: selection.multiYear }),
      selectedGranularity: selection.granularity,
      selectedYear: selection.year,
      selectedMonth: selection.month,
      periodBounds: {
        minBookingDate: accountBookStartDate.toISOString(),
        maxDate: startOfUtcDay(now).toISOString(),
      },
      periodDateRange: {
        from: selection.from.toISOString(),
        to: selection.to.toISOString(),
      },
      summary: node
        ? toNumericMoney({
            realizedGainLoss: node.realizedGainLoss,
            unrealizedGainLoss: node.unrealizedGainLoss,
            totalGainLoss: node.totalGainLoss,
          })
        : details.summary,
      sources: toNumericMoney({
        calculatedRealizedGainLoss:
          node?.account?.calculatedRealizedGainLoss ??
          details.summary.realizedGainLoss,
        recordedGainLoss: node?.account?.recordedGainLoss ?? 0,
        attributionExplanation: node?.account?.explanation ?? null,
        recordedAdjustments: sourceDetails.recordedAdjustments,
        executionResiduals: sourceDetails.executionResiduals,
      }),
      realizedEvents: details.realizedEvents,
      unrealizedOpenLots: details.unrealizedOpenLots,
      diagnostics: {
        skippedCount: details.skippedCount,
        items: sortDiagnostics(details.diagnostics),
      },
    },
  };
}

const pageStep = createServerFn({ method: "GET" })
  .validator(
    (data: PeriodOverviewRequest & { accountId: string } & ReadCursor) =>
      stepInput(data, readGainLossReconciliationInput(data)),
  )
  .handler(async ({ data: { query, continuation } }) => {
    await ensureAuthorizedForAccountBookId(query.accountBookId);
    startReadBudget();
    return runPriceRead("gain", query, continuation, () =>
      loadPeriodGainLossReconciliationPageData(query),
    );
  });

export const getPeriodGainLossReconciliationPageData = completeRead(pageStep);
export async function getPeriodGainLossReconciliation(
  args: Parameters<typeof getPeriodGainLossReconciliationPageData>[0],
) {
  return (await getPeriodGainLossReconciliationPageData(args)).reconciliation;
}

export type { PeriodGainLossReconciliation };
