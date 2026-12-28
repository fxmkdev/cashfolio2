import type { Prisma } from "../.prisma-client/client";
import { withAccountBookMutation } from "./account-book-mutation.server";
import { withDatabaseConflictRetry } from "./database-conflict-retry.server";
import { ensureAuthorizedAccountBookMutation } from "./mutation-guard.server";
import { invalidatePeriodBaseDataCacheForAccountBook } from "./period/cache/period-base-data-cache.server";

export type AccountBookMutationResult<T = undefined> = {
  data: T;
  invalidatePeriodCache: boolean;
};

/** Each attempt must read and write through its own locked transaction. */
export async function runAccountBookMutation<T>(
  accountBookId: string,
  operation: (
    tx: Prisma.TransactionClient,
  ) => Promise<AccountBookMutationResult<T>>,
  rethrowTransactionError?: (error: unknown) => never,
): Promise<T> {
  await ensureAuthorizedAccountBookMutation(accountBookId);
  const result = await withDatabaseConflictRetry(() =>
    withAccountBookMutation(accountBookId, operation),
  ).catch(rethrowTransactionError);

  // The write has committed. Never retry or translate cleanup as a failed write.
  if (result.invalidatePeriodCache) {
    await invalidatePeriodBaseDataCacheForAccountBook(accountBookId);
  }
  return result.data;
}
