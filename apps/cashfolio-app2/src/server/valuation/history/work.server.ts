import { createHash } from "node:crypto";
import { createId } from "@paralleldrive/cuid2";
import { getRedisClient } from "../../../redis.server";
import { prisma } from "../../../prisma.server";
import { parseMultiYearRequest } from "../../../shared/reporting/multi-year-period";
import { getBookCacheNamespace } from "../../book-cache/context.server";
import { readBookRevision } from "../../book-cache/revision.server";
import {
  resourceStorage,
  checkResourceBudget,
} from "../../resource-scope.server";
import { createValuationLookupContext } from "../lookup-context";
import { toDayString } from "../date-utils";
import { MAX_STEPS, type PendingRead } from "./continuation";
import { HistoryPending } from "./types";
import { priceWork } from "./scope.server";
import { createPriceWork, type QuoteState } from "./probe.server";

type Query = {
  accountBookId: string;
  period?: unknown;
  comparisonPeriod?: unknown;
  annualReport?: boolean;
};
type Checkpoint = { expires: number; step: number; quotes: QuoteState };
const LIMIT = 2 * 1024 * 1024;
const expired = () =>
  new Error("Price loading expired or the book changed. Please reload.");
function calendar(now = new Date()) {
  return {
    today: toDayString(now),
    publication: toDayString(
      createValuationLookupContext(now).latestFetchableDate,
    ),
  };
}
function applies(query: Query) {
  const period = query.period ?? query.comparisonPeriod;
  return (
    query.annualReport ||
    (typeof period === "string"
      ? !!parseMultiYearRequest(period)
      : !!period &&
        typeof period === "object" &&
        "granularity" in period &&
        period.granularity === "multi-year")
  );
}

function validCheckpoint(value: unknown): value is Checkpoint {
  if (
    !value ||
    typeof value !== "object" ||
    !("expires" in value) ||
    !("step" in value) ||
    !("quotes" in value)
  )
    return false;
  return (
    typeof value.expires === "number" &&
    value.expires > Date.now() &&
    typeof value.step === "number" &&
    Number.isSafeInteger(value.step) &&
    value.step > 0 &&
    value.step < MAX_STEPS &&
    !!value.quotes &&
    typeof value.quotes === "object" &&
    !Array.isArray(value.quotes) &&
    Object.values(value.quotes).every(
      (points: unknown) =>
        !!points &&
        typeof points === "object" &&
        !Array.isArray(points) &&
        Object.entries(points).every(
          ([date, price]) =>
            /^(range:)?\d{4}-\d\d-\d\d$/.test(date) &&
            (price === null ||
              price === "empty" ||
              (typeof price === "number" && Number.isFinite(price))),
        ),
    )
  );
}

async function storage(binding: string) {
  const redis = await getRedisClient();
  if (!redis)
    throw new Error(
      "Price loading requires shared storage to continue. Please try again.",
    );
  const prefix = `valuation:read:v1:${getBookCacheNamespace()}:${binding}:`;
  return {
    async take(id: string) {
      // A one-use cursor cannot be replayed, or consumed by another binding.
      const raw = await redis.getDel(prefix + id);
      if (!raw || raw.length > LIMIT) throw expired();
      const state: unknown = JSON.parse(raw);
      if (!validCheckpoint(state)) throw expired();
      return state;
    },
    async save(state: Checkpoint) {
      const remaining = state.expires - Date.now();
      const raw = JSON.stringify({ ...state, step: state.step + 1 });
      if (
        remaining <= 0 ||
        state.step + 1 >= MAX_STEPS ||
        Buffer.byteLength(raw) > LIMIT
      )
        throw expired();
      const continuation = createId();
      await redis.set(prefix + continuation, raw, { PX: remaining });
      return { continuation };
    },
  };
}

/** Called only after book authorization. Re-enter the original reader with
 * raw quotes, never with partially aggregated amounts or truncated lots. */
export async function runPriceRead<T>(
  reader: string,
  query: Query,
  continuation: string | undefined,
  read: () => Promise<T>,
  checkRevision?: (revision: string) => void,
): Promise<T | PendingRead> {
  const request = resourceStorage.getStore();
  if (!applies(query) || !request?.userId) {
    if (continuation) throw expired();
    return read();
  }
  const dates = calendar();
  const revision = await readBookRevision(prisma, query.accountBookId);
  checkRevision?.(revision);
  const binding = createHash("sha256")
    .update(JSON.stringify([request.userId, reader, query, revision, dates]))
    .digest("hex");
  const state: Checkpoint = continuation
    ? await (await storage(binding)).take(continuation)
    : { quotes: {}, expires: Date.now() + 900_000, step: 0 };
  const work = createPriceWork(
    dates.publication,
    state.quotes,
    () => request.attempts.size,
    request.deadline,
  );
  async function verify() {
    checkResourceBudget();
    const current = await readBookRevision(prisma, query.accountBookId);
    checkRevision?.(current);
    const now = calendar();
    if (
      revision !== current ||
      dates.today !== now.today ||
      dates.publication !== now.publication ||
      state.expires <= Date.now()
    )
      throw expired();
  }
  try {
    const result = await priceWork.run(work, read);
    await verify();
    return result;
  } catch (error) {
    await work.stop();
    if (!(error instanceof HistoryPending) || !work.progressed()) throw error;
    await verify();
    return (await storage(binding)).save(state);
  }
}
