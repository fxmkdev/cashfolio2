import { getRedisClient } from "../../redis.server";
import {
  getPeriodBaseCacheIndexKey,
  getPeriodCacheGenerationKey,
} from "../../shared/accounts/book-cache-keys";
import { createCacheFailureReporter } from "../money-cache-read";
import { checkResourceBudget } from "../resource-context.server";
import { getBookCacheNamespace, tryReadBookRevision } from "./context.server";

const reportPeriodBaseCacheInvalidationFailure = createCacheFailureReporter(
  "Failed to clean up obsolete period cache entries; database revision still enforces invalidation.",
);

export async function invalidatePeriodBaseDataCacheForAccountBook(
  accountBookId: string,
): Promise<void> {
  try {
    const redis = await getRedisClient();
    if (!redis) {
      return;
    }
    const cacheEnv = getBookCacheNamespace();
    const generationKey = getPeriodCacheGenerationKey({
      cacheEnv,
      accountBookId,
    });
    const previousGeneration = (await redis.get(generationKey)) ?? "0";
    const generation = await tryReadBookRevision({ accountBookId });
    if (generation === null) {
      return;
    }
    // Publish the cleanup hint before deleting obsolete entries. Even if any
    // Redis command fails, the committed DB revision already invalidated them.
    checkResourceBudget();
    await redis.set(generationKey, generation);
    const indexKey = getPeriodBaseCacheIndexKey({
      cacheEnv,
      accountBookId,
      generation: previousGeneration,
    });
    const members = await redis.sMembers(indexKey);
    if (members.length > 0) {
      checkResourceBudget();
      await redis.del([...members, indexKey]);
    } else {
      checkResourceBudget();
      await redis.del(indexKey);
    }
  } catch (error) {
    reportPeriodBaseCacheInvalidationFailure(error);
  }
}
