import { useTranslation } from "react-i18next";
import { useUserLocale } from "@/user-locale-context";
import type { StatementImportExistingBooking } from "@/server/statement-import";
import { useMemo } from "react";
import type { AccountOption } from "@/shared/accounts/account-options";
import type { LedgerAccount } from "../-ledger/page-types";
import {
  getStatementImportDraftStatus,
  type StatementImportDraft,
} from "./index";
import {
  getStatementImportGridRows,
  getStatementImportIgnoredCount,
  getStatementImportReadyCount,
  getStatementImportSummaryText,
  isStatementImportDisabled,
} from "./page-controller";

export function useStatementImportReviewDerivedState(args: {
  account: LedgerAccount;
  accountBookStartDate: Date;
  accountOptions: AccountOption[];
  existingBookings: StatementImportExistingBooking[];
  drafts: StatementImportDraft[];
  isSubmitting: boolean;
  isEditSubmitting: boolean;
}) {
  const {
    account,
    accountBookStartDate,
    accountOptions,
    existingBookings,
    drafts,
    isSubmitting,
    isEditSubmitting,
  } = args;
  const { t } = useTranslation("statement");
  const locale = useUserLocale();
  const counterAccountOptions = useMemo(
    () => accountOptions.filter((option) => option.value !== account.id),
    [account.id, accountOptions],
  );
  const statuses = useMemo(
    () =>
      new Map(
        drafts.map((draft) => [
          draft.id,
          getStatementImportDraftStatus({
            t,
            locale,
            draft,
            accounts: accountOptions,
            accountBookStartDate,
          }),
        ]),
      ),
    [accountBookStartDate, accountOptions, drafts, t, locale],
  );
  const readyCount = useMemo(
    () =>
      getStatementImportReadyCount({
        drafts,
        statuses,
      }),
    [drafts, statuses],
  );
  const ignoredCount = useMemo(
    () => getStatementImportIgnoredCount(drafts),
    [drafts],
  );
  const reviewRows = useMemo(
    () =>
      getStatementImportGridRows({
        account,
        existingBookings,
        drafts,
      }),
    [account, drafts, existingBookings],
  );

  return {
    counterAccountOptions,
    ignoredCount,
    importDisabled: isStatementImportDisabled({
      drafts,
      readyCount,
      isSubmitting,
      isEditSubmitting,
    }),
    includedCount: drafts.length - ignoredCount,
    readyCount,
    reviewRows,
    statuses,
    summaryText: getStatementImportSummaryText({
      t,
      locale,
      drafts,
      readyCount,
      ignoredCount,
    }),
  };
}
