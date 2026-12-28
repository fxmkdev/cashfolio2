import { accountIssueFor } from "../accounts/account-issues";
import { GAIN_LOSS_SIMPLE_TRANSACTION_INVARIANT_MESSAGE } from "../transactions/gain-loss-transaction-invariant";
import {
  isBookingDay,
  type TransactionIssue,
} from "../transactions/transaction-errors";
import type { MutationError } from "./mutation-errors";

// Older servers returned plain Errors. Decode only recognized constraints and
// never keep server text in dialog state. Remove after the rollout window.
const transactionConstraints = new Map<string, TransactionIssue>([
  [GAIN_LOSS_SIMPLE_TRANSACTION_INVARIANT_MESSAGE, { reason: "gainLossPair" }],
  [
    "Opening balance transactions can only be managed from account settings.",
    { reason: "opening" },
  ],
  [
    "Target account must use the same unit as the booking.",
    { reason: "unitMismatch" },
  ],
  ["Target account must be active.", { reason: "activeTarget" }],
  ["Target account was not found.", { reason: "missingTarget" }],
  [
    "Target account must be different from the current account.",
    { reason: "differentTarget" },
  ],
  ["Source booking unit details are incomplete.", { reason: "sourceUnit" }],
  ["Target account unit details are incomplete.", { reason: "targetUnit" }],
  ["Income categories cannot have debit entries.", { reason: "incomeDebit" }],
  [
    "Expense categories cannot have credit entries.",
    { reason: "expenseCredit" },
  ],
  [
    "One or more selected bookings no longer exist in this account book. Refresh and try again.",
    { reason: "missingBookings" },
  ],
  [
    "One or more selected transactions no longer exist in this account book. Refresh and try again.",
    { reason: "missingTransactions" },
  ],
]);

export function legacyMutationError(
  message: string,
): Pick<
  MutationError,
  "latestStart" | "transactionIssues" | "accountIssue" | "legacyIssue"
> {
  const accountIssue = accountIssueFor(message);
  if (accountIssue) return { accountIssue };
  const issue = transactionConstraints.get(message);
  if (issue) return { transactionIssues: [issue] };
  if (message === "The selected transaction changed. Refresh and try again.")
    return { legacyIssue: "changed" };
  if (message === "Target account is no longer active.")
    return { legacyIssue: "inactive" };

  const latestStart =
    /^Start date cannot be after first non-opening booking date \((\d{4}-\d{2}-\d{2})\)\.$/.exec(
      message,
    );
  // A split transaction can report the same boundary for several bookings.
  // Extract just the first date, never the surrounding server text.
  const earliestBooking =
    /(?:^|Booking \d+: )Date cannot be before account book start date \((\d{4}-\d{2}-\d{2})\)\.(?= Booking \d+: |$)/.exec(
      message,
    );

  if (latestStart && isBookingDay(latestStart[1]))
    return { latestStart: latestStart[1] };
  if (earliestBooking && isBookingDay(earliestBooking[1]))
    return {
      transactionIssues: [{ reason: "earlyDate", date: earliestBooking[1] }],
    };
  return {};
}
