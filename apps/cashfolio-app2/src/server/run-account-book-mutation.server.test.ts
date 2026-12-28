import { beforeEach, expect, it, vi } from "vitest";
import { Prisma } from "../.prisma-client/client";
import { ACCOUNT_BOOK_BUSY_CODE } from "../shared/resources/mutation-errors";
import { runAccountBookMutation } from "./run-account-book-mutation.server";

const mocks = vi.hoisted(() => ({
  sameOrigin: vi.fn(),
  authorize: vi.fn(),
  transaction: vi.fn(),
  cleanup: vi.fn(),
}));
vi.mock("../security/same-origin.server", () => ({
  ensureSameOriginRequestFromServerContext: mocks.sameOrigin,
}));
vi.mock("../account-books/functions.server", () => ({
  ensureAuthorizedForAccountBookId: mocks.authorize,
}));
vi.mock("../prisma.server", () => ({
  prisma: { $transaction: mocks.transaction },
}));
vi.mock("./period/cache/period-base-data-cache.server", () => ({
  invalidatePeriodBaseDataCacheForAccountBook: mocks.cleanup,
}));
vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn() }));

const lock = vi.fn();
const commit = vi.fn();
const operation = vi.fn();
const rethrow = vi.fn((error: unknown): never => {
  throw error;
});
const conflict = new Prisma.PrismaClientKnownRequestError("conflict", {
  code: "P2034",
  clientVersion: "test",
});

beforeEach(() => {
  vi.resetAllMocks();
  lock.mockResolvedValue([{ id: "book" }]);
  operation.mockResolvedValue({ data: "saved", invalidatePeriodCache: true });
  mocks.transaction.mockImplementation(async (callback) => {
    const tx = { $executeRaw: vi.fn(), $queryRaw: lock };
    const result = await callback(tx);
    await commit();
    return result;
  });
});

it("authorizes once, reacquires the lock after rollback and cleans up only after commit", async () => {
  commit.mockRejectedValueOnce(conflict);
  await expect(
    runAccountBookMutation("book", operation, rethrow),
  ).resolves.toBe("saved");
  expect(mocks.sameOrigin).toHaveBeenCalledOnce();
  expect(mocks.sameOrigin).toHaveBeenCalledBefore(mocks.authorize);
  expect(mocks.authorize).toHaveBeenCalledExactlyOnceWith("book", "OWNER");
  expect(mocks.authorize).toHaveBeenCalledBefore(mocks.transaction);
  expect(mocks.transaction).toHaveBeenCalledTimes(2);
  expect(operation).toHaveBeenCalledTimes(2);
  expect(operation.mock.calls[0][0]).not.toBe(operation.mock.calls[1][0]);
  expect(lock).toHaveBeenCalledTimes(2);
  for (const attempt of [0, 1]) {
    expect(lock.mock.calls[attempt][1]).toBe("book");
    expect(lock.mock.contexts[attempt]).toBe(operation.mock.calls[attempt][0]);
    expect(lock.mock.invocationCallOrder[attempt]).toBeLessThan(
      operation.mock.invocationCallOrder[attempt],
    );
  }
  expect(rethrow).not.toHaveBeenCalled();
  expect(commit).toHaveBeenCalledTimes(2);
  expect(mocks.cleanup).toHaveBeenCalledExactlyOnceWith("book");
  expect(commit.mock.invocationCallOrder[1]).toBeLessThan(
    mocks.cleanup.mock.invocationCallOrder[0],
  );
});

it("stops after three conflicts and maps only the final failure", async () => {
  operation.mockRejectedValue(conflict);
  await expect(runAccountBookMutation("book", operation, rethrow)).rejects.toBe(
    conflict,
  );
  expect(mocks.authorize).toHaveBeenCalledOnce();
  expect(lock).toHaveBeenCalledTimes(3);
  expect(rethrow).toHaveBeenCalledExactlyOnceWith(conflict);
  expect(mocks.cleanup).not.toHaveBeenCalled();
});

it("keeps authorization outside retries and transaction error mapping", async () => {
  mocks.authorize.mockRejectedValueOnce(conflict);
  await expect(runAccountBookMutation("book", operation, rethrow)).rejects.toBe(
    conflict,
  );
  expect(mocks.authorize).toHaveBeenCalledOnce();
  expect(mocks.transaction).not.toHaveBeenCalled();
  expect(rethrow).not.toHaveBeenCalled();
  expect(mocks.cleanup).not.toHaveBeenCalled();
});

it("returns a busy book after one lock timeout without running the operation", async () => {
  lock.mockRejectedValueOnce(
    Object.assign(new Error("timeout"), { code: "55P03" }),
  );
  await expect(runAccountBookMutation("book", operation)).rejects.toEqual({
    code: ACCOUNT_BOOK_BUSY_CODE,
  });
  expect(mocks.transaction).toHaveBeenCalledOnce();
  expect(operation).not.toHaveBeenCalled();
  expect(mocks.cleanup).not.toHaveBeenCalled();
});

it("does not replay a validation rollback", async () => {
  const invalid = new Error("stale hierarchy");
  operation.mockRejectedValueOnce(invalid);
  await expect(runAccountBookMutation("book", operation)).rejects.toBe(invalid);
  expect(operation).toHaveBeenCalledOnce();
  expect(commit).not.toHaveBeenCalled();
  expect(mocks.cleanup).not.toHaveBeenCalled();
});

it("does not replay a completed operation when the commit response is lost", async () => {
  const lost = new Prisma.PrismaClientKnownRequestError("connection closed", {
    code: "P1017",
    clientVersion: "test",
  });
  commit.mockRejectedValueOnce(lost);
  await expect(runAccountBookMutation("book", operation)).rejects.toBe(lost);
  expect(operation).toHaveBeenCalledOnce();
  expect(commit).toHaveBeenCalledOnce();
  expect(mocks.cleanup).not.toHaveBeenCalled();
});

it("returns the committed no-op result without cleanup", async () => {
  operation.mockResolvedValueOnce({
    data: "unchanged",
    invalidatePeriodCache: false,
  });
  await expect(runAccountBookMutation("book", operation)).resolves.toBe(
    "unchanged",
  );
  expect(commit).toHaveBeenCalledOnce();
  expect(mocks.cleanup).not.toHaveBeenCalled();
});

it("never retries or maps a conflict-shaped cleanup failure as a transaction failure", async () => {
  mocks.cleanup.mockRejectedValueOnce(conflict);
  await expect(runAccountBookMutation("book", operation, rethrow)).rejects.toBe(
    conflict,
  );
  expect(operation).toHaveBeenCalledOnce();
  expect(commit).toHaveBeenCalledOnce();
  expect(mocks.cleanup).toHaveBeenCalledOnce();
  expect(rethrow).not.toHaveBeenCalled();
});
