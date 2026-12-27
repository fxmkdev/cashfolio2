import { accountIssueFor } from "@/shared/accounts/account-issues";
export function rethrowAccountIssue(error: unknown): never {
  if (error instanceof Error && !("code" in error)) {
    const issue = accountIssueFor(error.message);
    if (issue) throw { code: "accountConstraint", issue };
  }
  throw error;
}
export function withAccountIssues<T>(validate: (input: unknown) => T) {
  return (input: unknown) => {
    try {
      return validate(input);
    } catch (error) {
      rethrowAccountIssue(error);
    }
  };
}
