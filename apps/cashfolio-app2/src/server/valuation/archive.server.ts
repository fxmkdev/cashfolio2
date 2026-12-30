import type { getRedisClient } from "../../redis.server";
import { checkResourceBudget } from "../resource-context.server";
import { ARCHIVE_TTL_SECONDS } from "./constants";
import type { CachedRateResult } from "./types";

type Redis = NonNullable<Awaited<ReturnType<typeof getRedisClient>>>;
const DAY = 86_400_000;
const WIDTH = 1024;
const blockOf = (day: number) => Math.floor(day / WIDTH);
const firstBlock = blockOf(Date.parse("0000-01-01T00:00:00Z") / DAY);
const marker = (block: number) => `block:${block}`;

export async function storeArchiveRate(
  redis: Redis,
  key: string,
  timestamp: number,
  rate: number,
) {
  const day = timestamp / DAY;
  // HSETEX publishes the sample, block marker and both expirations together.
  // Redis expires the fields even if the separate series cap fails.
  await redis.hSetEx(
    key,
    { [day]: rate, [marker(blockOf(day))]: 1 },
    { expiration: { type: "EX", value: ARCHIVE_TTL_SECONDS } },
  );
  checkResourceBudget();
  await redis.expire(key, ARCHIVE_TTL_SECONDS, "NX");
}

async function readBlock(redis: Redis, key: string, through: number) {
  const length = through - blockOf(through) * WIDTH + 1;
  const days = Array.from({ length }, (_, i) => String(through - i));
  checkResourceBudget();
  const prices = await redis.hmGet(key, days);
  const index = prices.findIndex((price) => price !== null);
  if (index < 0) return null;
  return { timestamp: (through - index) * DAY, rate: Number(prices[index]) };
}

// Search only the eligible prefix of the current block, then skip empty
// blocks via the sparse directory. Each HMGET has at most WIDTH fields.
export async function readArchiveRate(
  redis: Redis,
  key: string,
  timestamp: number,
): Promise<CachedRateResult | null> {
  const day = Math.floor(timestamp / DAY);
  const exact = await redis.hGet(key, String(day));
  if (exact !== null) return { timestamp: day * DAY, rate: Number(exact) };
  const current = await readBlock(redis, key, day);
  if (current) return current;

  for (let end = blockOf(day) - 1; end >= firstBlock; end -= WIDTH) {
    const length = Math.min(WIDTH, end - firstBlock + 1);
    const blocks = Array.from({ length }, (_, i) => marker(end - i));
    checkResourceBudget();
    const present = await redis.hmGet(key, blocks);
    for (const [i, value] of present.entries()) {
      if (value === null) continue;
      const previous = await readBlock(redis, key, (end - i + 1) * WIDTH - 1);
      if (previous) return previous;
    }
  }
  return null;
}
