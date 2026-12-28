import type { TFunction } from "i18next";
import { formatUtcDateForLocale } from "@/shared/date";
import type { MutationError } from "@/shared/resources/mutation-errors";
import type { TransactionIssue } from "@/shared/transactions/transaction-errors";
import { RESOURCE_LIMITS } from "@/shared/resources/resource-limits";
import type { UserLocale } from "@/user-locale";

// Simple entry generates two bookings from a single Date field. Split entry
// keeps the original issues so users can identify each affected row.
export function simpleTransactionError(error: MutationError | null) {
  if (!error?.transactionIssues) return error;
  const dates = new Set<string>();
  const transactionIssues: TransactionIssue[] = [];
  for (const issue of error.transactionIssues) {
    if (issue.reason !== "earlyDate") {
      transactionIssues.push(issue);
    } else if (!dates.has(issue.date)) {
      dates.add(issue.date);
      transactionIssues.push({ reason: "earlyDate", date: issue.date });
    }
  }
  return { ...error, transactionIssues };
}

export function transactionIssueMessage(
  issue: TransactionIssue,
  t: TFunction<"mutation">,
  locale: UserLocale,
) {
  const message = issueText(issue, t, locale);
  return issue.booking
    ? t("transactions:bookingIssue", { number: issue.booking, message })
    : message;
}

function issueText(
  issue: TransactionIssue,
  t: TFunction<"mutation">,
  locale: UserLocale,
) {
  switch (issue.reason) {
    case "opening":
      return t("mutation:opening");
    case "gainLossPair":
      return t("mutation:gainLossPair");
    case "incomeDebit":
      return t("mutation:incomeDebit");
    case "expenseCredit":
      return t("mutation:expenseCredit");
    case "missingBookings":
      return t("mutation:missingBookings");
    case "staleEdit":
      return t("mutation:staleEdit");
    case "missingTransactions":
      return t("mutation:missingTransactions");
    case "missingTarget":
      return t("mutation:missingTarget");
    case "activeTarget":
      return t("mutation:activeTarget");
    case "differentTarget":
      return t("mutation:differentTarget");
    case "sourceUnit":
      return t("mutation:sourceUnit");
    case "targetUnit":
      return t("mutation:targetUnit");
    case "unitMismatch":
      return t("mutation:unitMismatch");
    case "invalidDate":
      return t("transactions:invalidDate");
    case "dateRequired":
      return t("transactions:dateRequired");
    case "positive":
      return t("transactions:positive");
    case "incomeDirection":
      return t("transactions:incomeDirection");
    case "expenseDirection":
      return t("transactions:expenseDirection");
    case "simpleBalance":
      return t("transactions:simpleBalance");
    case "simpleUnit":
      return t("transactions:simpleUnit");
    case "requiredAccount":
      return t("transactions:requiredAccount");
    case "requiredUnit":
      return t("transactions:requiredUnit");
    case "nonzero":
      return t("transactions:nonzero");
    case "minimum":
      return t("transactions:minimum");
    case "missingCurrentAccount":
      return t("transactions:missingCurrentAccount");
    case "missingAccount":
      return t("common:missingAccount");
    case "accountMismatch":
      return t("transactions:accountMismatch");
    case "invalidAmount":
      return t("transactions:invalidAmount");
    case "zeroSum":
      return t("transactions:zeroSum");
    case "currencyRequired":
      return t("transactions:currencyRequired");
    case "cryptoRequired":
      return t("transactions:cryptoRequired");
    case "securityRequired":
      return t("transactions:securityRequired");
    case "counterActive":
      return t("transactions:counterActive");
    case "differentAccount":
      return t("transactions:differentAccount");
    case "unsupported":
      return t("transactions:unsupported");
    case "invalidDirection":
      return t("transactions:invalidDirection");
    case "earlyDate":
      return t("earlyDate", {
        date: formatUtcDateForLocale(new Date(issue.date), locale),
      });
    case "unitLimit":
      return t("transactions:unitLimit", {
        max: RESOURCE_LIMITS.unitCode.toLocaleString(locale),
      });
    case "bookingLimit":
      return t("transactions:bookingLimit", {
        max: RESOURCE_LIMITS.bookingsPerTransaction.toLocaleString(locale),
      });
    case "descriptionLimit":
      return t("transactions:descriptionLimit", {
        max: RESOURCE_LIMITS.description.toLocaleString(locale),
      });
    case "bulkLimit":
      return t("transactions:bulkLimit", {
        max: RESOURCE_LIMITS.bulkItems.toLocaleString(locale),
      });
  }
}
