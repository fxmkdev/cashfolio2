import { expect } from "vitest";
import type { TransactionIssue } from "@/shared/transactions/transaction-errors";

export function withTransactionIssue(issue: TransactionIssue) {
  return expect.objectContaining({
    code: "transactionValidation",
    issues: expect.arrayContaining([expect.objectContaining(issue)]),
  });
}
