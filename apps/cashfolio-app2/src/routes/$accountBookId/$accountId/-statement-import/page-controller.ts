import type { TFunction } from "i18next";
import {
  type BookingPeriodBounds,
  getBookingPeriodValue,
  getLatestBookingDate,
} from "@/shared/transactions/transaction-period";
import type { LedgerSearch } from "../-ledger/page-types";
import type { TransactionMutationValues } from "@/shared/transactions/transaction-input";
import type { StatementImportDraft, StatementImportDraftStatus } from "./index";

export {
  getStatementImportReviewRows,
  getStatementImportBalanceCarriedForwardRow,
  getStatementImportGridRows,
  isStatementImportReviewDraftRow,
  STATEMENT_IMPORT_BALANCE_CARRIED_FORWARD_ROW_ID,
  type StatementImportGridRow,
} from "./balance";

export function getStatementImportSuccessLedgerSearch(args: {
  selectedPeriodValue?: string;
  periodBounds?: BookingPeriodBounds;
  transactions: TransactionMutationValues[];
  createdTransactions: { id: string }[];
}): LedgerSearch {
  const latestImportedTransaction = args.transactions.reduce<{
    date: Date;
    index: number;
  } | null>((latest, transaction, index) => {
    const nextDate = getLatestBookingDate(transaction.bookings);
    if (!nextDate) return latest;
    if (!latest || nextDate > latest.date) {
      return { date: nextDate, index };
    }
    return latest;
  }, null);
  const latestBookingDate = latestImportedTransaction?.date ?? null;
  const transactionId =
    args.selectedPeriodValue && latestImportedTransaction
      ? (args.createdTransactions[latestImportedTransaction.index]?.id ??
        args.createdTransactions.at(-1)?.id)
      : args.createdTransactions.at(-1)?.id;
  const period =
    args.selectedPeriodValue && latestBookingDate
      ? getBookingPeriodValue({
          date: latestBookingDate,
          currentPeriodValue: args.selectedPeriodValue,
          periodBounds: args.periodBounds,
        })
      : args.selectedPeriodValue;

  return {
    period,
    transactionId,
  };
}

export function getStatementImportIncludedDrafts(
  drafts: StatementImportDraft[],
): StatementImportDraft[] {
  return drafts.filter((draft) => !draft.ignored);
}

export function getStatementImportReadyCount(args: {
  drafts: StatementImportDraft[];
  statuses: Map<string, StatementImportDraftStatus>;
}): number {
  return getStatementImportIncludedDrafts(args.drafts).filter(
    (draft) => args.statuses.get(draft.id)?.kind === "ready",
  ).length;
}

export function getStatementImportIgnoredCount(
  drafts: StatementImportDraft[],
): number {
  return drafts.length - getStatementImportIncludedDrafts(drafts).length;
}

export function getStatementImportSummaryText(args: {
  t: TFunction<"statement">;
  locale: string;
  drafts: StatementImportDraft[];
  readyCount: number;
  ignoredCount: number;
}): string {
  const { t, locale } = args;
  if (!args.drafts.length) return t("statement:noStatement");
  const ready = args.readyCount.toLocaleString(locale),
    total = args.drafts.length.toLocaleString(locale);
  return args.ignoredCount > 0
    ? t("statement:withIgnored", {
        ready,
        total,
        ignored: args.ignoredCount.toLocaleString(locale),
      })
    : t("statement:summary", { ready, total });
}

export function getStatementImportTransactionsToSubmit(
  drafts: StatementImportDraft[],
): TransactionMutationValues[] {
  return getStatementImportIncludedDrafts(drafts).map(
    (draft) => draft.transaction,
  );
}

export function isStatementImportDisabled(args: {
  drafts: StatementImportDraft[];
  readyCount: number;
  isSubmitting: boolean;
  isEditSubmitting: boolean;
}): boolean {
  const includedDrafts = getStatementImportIncludedDrafts(args.drafts);
  return (
    args.isSubmitting ||
    args.isEditSubmitting ||
    includedDrafts.length === 0 ||
    args.readyCount !== includedDrafts.length
  );
}

export function setStatementImportDraftSelection(args: {
  drafts: StatementImportDraft[];
  selectedDraftIds: string[];
}): StatementImportDraft[] {
  const selectedDraftIds = new Set(args.selectedDraftIds);
  let changed = false;
  const drafts = args.drafts.map((draft) => {
    const ignored = !selectedDraftIds.has(draft.id);
    if (draft.ignored === ignored) {
      return draft;
    }

    changed = true;
    return {
      ...draft,
      ignored,
    };
  });
  return changed ? drafts : args.drafts;
}
