import { createClient, type AnyRedisClientOptions } from "redis";

export const redisClientOptions = {
  RESP: 2,
  // The app role excludes the optional CLIENT SETINFO handshake.
  disableClientInfo: true,
  commandOptions: {
    timeout: 1_000,
  },
} satisfies AnyRedisClientOptions;

function createRedisClient(redisUrl: string) {
  return createClient({
    ...redisClientOptions,
    url: redisUrl,
    socket: { connectTimeout: 1_000, reconnectStrategy: false },
  });
}

type RedisClient = ReturnType<typeof createRedisClient>;

let redisClient: RedisClient | null = null;
let redisConnectPromise: Promise<RedisClient | null> | null = null;
let hasWarnedMissingRedisUrl = false;
let hasWarnedRedisUnavailable = false;

export async function getRedisClient(): Promise<RedisClient | null> {
  const redisUrl = process.env.REDIS_URL?.trim();
  if (!redisUrl) {
    if (!hasWarnedMissingRedisUrl) {
      console.warn(
        "REDIS_URL is not set; valuation rates will not be cached in Redis TimeSeries.",
      );
      hasWarnedMissingRedisUrl = true;
    }
    return null;
  }

  if (!redisClient) {
    redisClient = createRedisClient(redisUrl);
    redisClient.on("error", (error) => {
      console.error("Redis Client Error", error);
    });
  }

  if (!redisClient.isOpen) {
    redisConnectPromise ??= (async () => {
      try {
        await redisClient.connect();
        return redisClient;
      } catch (error) {
        if (!hasWarnedRedisUnavailable) {
          console.warn(
            "Unable to connect to Redis; continuing without valuation cache.",
            error,
          );
          hasWarnedRedisUnavailable = true;
        }
        return null;
      } finally {
        redisConnectPromise = null;
      }
    })();

    const connectedClient = await redisConnectPromise;
    if (!connectedClient || !connectedClient.isOpen) {
      return null;
    }
  }

  return redisClient;
}
