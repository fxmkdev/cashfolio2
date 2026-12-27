import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { PrismaClient } from "../.prisma-client/client";
import { sharedBookImpact } from "../shared/users/user-deletion";
import { UserRole } from "../.prisma-client/enums";

const auth = vi.hoisted(() => ({
  admin: vi.fn(),
  user: vi.fn(),
  authenticated: vi.fn(),
  deleteLogto: vi.fn(),
  getLogto: vi.fn(),
  session: vi.fn(),
}));
const deleteBookScopedRedisDataForAccountBooks = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({
  createServerFn() {
    let validate = (data: unknown) => data;
    const chain = {
      validator(fn: typeof validate) {
        validate = fn;
        return chain;
      },
      handler(fn: (input: { data: unknown }) => unknown) {
        return (input: { data: unknown }) =>
          fn({ data: validate(input?.data) });
      },
    };
    return chain;
  },
}));
vi.mock("../users/functions.server", () => ({
  ensureUserHasRole: auth.admin,
  ensureUser: auth.user,
}));
vi.mock("../auth/functions.server", () => ({
  ensureAuthenticated: auth.authenticated,
}));
vi.mock("../auth/logto.server", () => ({ destroyLogtoSession: auth.session }));
vi.mock("../auth/logto-management.server", () => ({
  deleteLogtoUser: auth.deleteLogto,
  getLogtoUser: auth.getLogto,
  getLogtoUsers: async () => new Map(),
}));
vi.mock("../security/same-origin.server", () => ({
  ensureSameOriginRequest: vi.fn(),
  ensureSameOriginRequestFromServerContext: vi.fn(),
}));
vi.mock("./user-deletion-redis.server", () => ({
  deleteBookScopedRedisDataForAccountBooks,
}));

const run = promisify(execFile);
const adminUrl = new URL(
  process.env.MUTATION_TEST_ADMIN_DATABASE_URL ??
    "postgresql://postgres:postgres@127.0.0.1:5433/postgres",
);
if (
  !["postgresql:", "postgres:"].includes(adminUrl.protocol) ||
  !["127.0.0.1", "localhost", "postgres"].includes(adminUrl.hostname) ||
  adminUrl.pathname !== "/postgres" ||
  [...adminUrl.searchParams.keys()].some((key) => key !== "schema")
) {
  throw new Error(
    "Admin mutation tests require a local postgres maintenance database without routing options.",
  );
}
const databaseName = `admin_mutation_test_${randomUUID().replaceAll("-", "")}`;
const databaseUrl = new URL(adminUrl);
databaseUrl.pathname = `/${databaseName}`;
const admin = new PrismaClient({
  adapter: new PrismaPg({ connectionString: adminUrl.href }),
});
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: databaseUrl.href }),
});
let applicationDb: PrismaClient | undefined;
let created = false;
let users: typeof import("./admin-users");
let deletion: typeof import("./user-deletion.server");
let boundary: typeof import("./admin-mutation.server");

function demote(actor: string, target: string) {
  auth.admin.mockResolvedValueOnce({ id: actor });
  return users.updateAdminUserRoles({ data: { userId: target, roles: [] } });
}
function remove(actor: string, target: string) {
  auth.admin.mockResolvedValueOnce({ id: actor });
  return users.deleteAdminUser({
    data: { userId: target, confirmation: `${target}@example.test` },
  });
}
async function previewImpact(target: string) {
  auth.authenticated.mockResolvedValueOnce({ claims: { sub: target } });
  const preview = await deletion.getUserDeletionPreview();
  return sharedBookImpact(preview.accountBooksToDelete);
}
function selfDelete(target: string, reviewedImpact?: string) {
  auth.authenticated.mockResolvedValueOnce({ claims: { sub: target } });
  return deletion.deleteAuthenticatedUser(reviewedImpact);
}
async function activeAdminIds() {
  return (
    await db.user.findMany({
      where: { roles: { has: UserRole.ADMIN }, deletionPending: false },
      orderBy: { id: "asc" },
    })
  ).map((user) => user.id);
}

async function createBook(id: string, memberIds: string[]) {
  await db.accountBook.create({
    data: {
      id,
      name: id,
      referenceCurrency: "CHF",
      startDate: new Date("2026-01-01"),
      userLinks: {
        create: memberIds.map((userId, index) => ({
          userId,
          role: index === 0 ? ("OWNER" as const) : ("VIEWER" as const),
        })),
      },
      groups: {
        create: { id: `${id}-group`, name: "Assets", type: "BALANCE" },
      },
      accounts: {
        create: {
          id: `${id}-account`,
          name: "Cash",
          type: "BALANCE",
          groupId: `${id}-group`,
        },
      },
      transactions: {
        create: { id: `${id}-transaction`, description: "Opening" },
      },
      bookings: {
        create: {
          date: new Date("2026-01-01"),
          description: "Opening balance",
          transactionId: `${id}-transaction`,
          accountId: `${id}-account`,
          unit: "CURRENCY",
          currency: "CHF",
          value: "100.00",
        },
      },
    },
  });
}

async function financialRowCounts(accountBookId: string) {
  const where = { accountBookId };
  return Promise.all([
    db.accountGroup.count({ where }),
    db.account.count({ where }),
    db.transaction.count({ where }),
    db.booking.count({ where }),
  ]);
}

function signal() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Commit all reservations before allowing either identity deletion to finish. */
async function withLogtoBarrier(
  targets: string[],
  check: (
    release: (index: number) => void,
    deletions: Promise<void>[],
  ) => Promise<void>,
) {
  const gates = targets.map(() => ({
    reached: signal(),
    resume: signal(),
  }));
  const assigned = new Set<number>();
  auth.deleteLogto.mockImplementation(async (externalId: string) => {
    const index = targets.findIndex(
      (target, index) => target === externalId && !assigned.has(index),
    );
    assigned.add(index);
    const gate = gates[index];
    gate.reached.resolve();
    await gate.resume.promise;
  });
  const impacts = await Promise.all(targets.map(previewImpact));
  const deletions = targets.map((target, i) => selfDelete(target, impacts[i]));
  const settled = Promise.allSettled(deletions);
  try {
    await Promise.race([
      Promise.all(gates.map((gate) => gate.reached.promise)),
      settled.then((outcomes) => {
        throw new Error(
          `Deletion ended before the Logto barrier: ${JSON.stringify(outcomes)}`,
        );
      }),
    ]);
    await check((index) => gates[index].resume.resolve(), deletions);
  } finally {
    for (const gate of gates) gate.resume.resolve();
    await settled;
  }
}

/** Pause the first operation after its lock and observe the second waiting in PG. */
async function race(
  first: () => Promise<unknown>,
  second: () => Promise<unknown>,
) {
  let acquired!: () => void;
  const locked = new Promise<void>((resolve) => {
    acquired = resolve;
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const original = boundary.withAdminMutation;
  const spy = vi
    .spyOn(boundary, "withAdminMutation")
    .mockImplementationOnce((operation) =>
      original(async (tx) => {
        acquired();
        await gate;
        return operation(tx);
      }),
    );
  const firstResult = first();
  let results: Promise<PromiseSettledResult<unknown>[]> = Promise.allSettled([
    firstResult,
  ]);
  try {
    await Promise.race([locked, firstResult]);
    const secondResult = second();
    results = Promise.allSettled([firstResult, secondResult]);
    await expect
      .poll(async () => {
        const [row] = await db.$queryRaw<
          { waiting: boolean }[]
        >`SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock' AND query LIKE '%pg_advisory_xact_lock%') AS waiting`;
        return row.waiting;
      })
      .toBe(true);
    release();
    return await results;
  } finally {
    release();
    await results;
    spy.mockRestore();
  }
}

describe("Admin and user deletion invariants against disposable PostgreSQL", () => {
  beforeAll(async () => {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${databaseName}"`);
    created = true;
    await run("pnpm", ["exec", "prisma", "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: databaseUrl.href },
      maxBuffer: 4 * 1024 * 1024,
    });
    process.env.DATABASE_URL = databaseUrl.href;
    applicationDb = (await import("../prisma.server")).prisma;
    boundary = await import("./admin-mutation.server");
    users = await import("./admin-users");
    deletion = await import("./user-deletion.server");
  });
  beforeEach(async () => {
    vi.resetAllMocks();
    await db.accountBook.deleteMany();
    await db.user.deleteMany();
    await db.user.createMany({
      data: ["a", "b"].map((id) => ({
        id,
        externalId: id,
        roles: [UserRole.ADMIN],
      })),
    });
    auth.admin.mockResolvedValue({ id: "a" });
    auth.getLogto.mockImplementation(async (id: string) => ({
      id,
      primaryEmail: `${id}@example.test`,
      name: id,
      username: null,
      avatar: null,
    }));
    auth.deleteLogto.mockResolvedValue(undefined);
    deleteBookScopedRedisDataForAccountBooks.mockImplementation(
      async (deletedBookIds: string[]) => {
        // A separate connection must see committed deletion before Redis runs.
        for (const id of deletedBookIds) {
          expect(await db.accountBook.findUnique({ where: { id } })).toBeNull();
          expect(await financialRowCounts(id)).toEqual([0, 0, 0, 0]);
        }
      },
    );
  });
  afterAll(async () => {
    await Promise.all([db.$disconnect(), applicationDb?.$disconnect()]);
    if (created)
      await admin.$executeRawUnsafe(
        `DROP DATABASE "${databaseName}" WITH (FORCE)`,
      );
    await admin.$disconnect();
  });

  it("enforces exactly one Owner at commit", async () => {
    await expect(createBook("orphan", [])).rejects.toThrow();
    await createBook("owned", ["a"]);
    await expect(
      db.userAccountBookLink.create({
        data: { accountBookId: "owned", userId: "b", role: "OWNER" },
      }),
    ).rejects.toThrow();
    await expect(
      db.userAccountBookLink.deleteMany({ where: { accountBookId: "owned" } }),
    ).rejects.toThrow();
    expect(
      await db.userAccountBookLink.count({ where: { accountBookId: "owned" } }),
    ).toBe(1);
  });
  it("rechecks sharing before reservation, then deletes owned books and leaves viewed books", async () => {
    await createBook("mine", ["b", "a"]);
    await createBook("theirs", ["a", "b"]);
    await expect(selfDelete("b")).rejects.toThrow("Sharing changed");
    expect(auth.deleteLogto).not.toHaveBeenCalled();
    await selfDelete("b", await previewImpact("b"));
    expect(await db.accountBook.findMany({ select: { id: true } })).toEqual([
      { id: "theirs" },
    ]);
    expect(await db.userAccountBookLink.count()).toBe(1);
  });
  it("rejects financial and settings writes by a Viewer even if they own another book", async () => {
    const { deleteTransaction } =
      await import("./transactions/transactions-mutations");
    const { updateAccountBookSettings } =
      await import("./accounts/settings/handlers");
    await createBook("shared", ["a", "b"]);
    await createBook("mine", ["b"]);
    auth.user.mockResolvedValue({ id: "b", externalId: "b" });
    const transactionId = "shared-transaction";
    await expect(
      deleteTransaction({ data: { accountBookId: "shared", transactionId } }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      deleteTransaction({ data: { accountBookId: "mine", transactionId } }),
    ).rejects.toMatchObject({ code: "P2025" });
    await expect(
      updateAccountBookSettings({
        data: {
          accountBookId: "shared",
          name: "Other",
          referenceCurrency: "USD",
          startDate: "2026-01-01",
        },
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (await db.accountBook.findUniqueOrThrow({ where: { id: "shared" } }))
        .name,
    ).toBe("shared");
    expect(await financialRowCounts("shared")).toEqual([1, 2, 1, 1]);
  });
  it("invalidates replaced, cancelled and expired links and requires a new invitation after leaving", async () => {
    vi.stubEnv("ACCOUNT_BOOK_SHARING_ENABLED", "true");
    const sharing = await import("./book-sharing");
    await createBook("home", ["a"]);
    const book = { accountBookId: "home" };
    const email = "b@example.test";
    auth.user.mockResolvedValue({ id: "b", externalId: "b" });
    auth.authenticated.mockResolvedValue({
      claims: { sub: "b", email, email_verified: true },
    });
    const asOwner = () =>
      auth.user.mockResolvedValueOnce({ id: "a", externalId: "a" });
    const invite = () => {
      asOwner();
      return sharing.inviteViewer({ data: { ...book, email } });
    };
    const redeem = (token: string) =>
      sharing.acceptInvitation({ data: { token } });
    const original = await invite();
    const replacement = await invite();
    await expect(redeem(original)).rejects.toThrow("unavailable");
    const pending = await db.accountBookInvitation.findFirstOrThrow({
      where: book,
    });
    asOwner();
    await sharing.cancelInvitation({ data: { ...book, id: pending.id } });
    await expect(redeem(replacement)).rejects.toThrow("unavailable");
    const expired = await invite();
    await db.accountBookInvitation.updateMany({
      where: book,
      data: { expiresAt: new Date(0) },
    });
    await expect(redeem(expired)).rejects.toThrow("unavailable");
    expect(await db.userAccountBookLink.count()).toBe(1);
    const current = await invite();
    await expect(redeem(current)).resolves.toBe("home");
    await sharing.leaveBook({ data: book });
    await expect(redeem(current)).rejects.toThrow("unavailable");
    expect(await db.userAccountBookLink.count()).toBe(1);
    expect(await financialRowCounts("home")).toEqual([1, 2, 1, 1]);
  });
  it("serializes invitation use and blocks direct Viewer writes and access after revocation", async () => {
    vi.stubEnv("ACCOUNT_BOOK_SHARING_ENABLED", "true");
    const sharing = await import("./book-sharing");
    const { deleteAccountBook } = await import("./accounts/settings/handlers");
    await createBook("household", ["a"]);
    const book = { accountBookId: "household" };
    const email = "b@example.test";
    auth.user.mockResolvedValue({ id: "a", externalId: "a" });
    const token = await sharing.inviteViewer({ data: { ...book, email } });
    auth.user.mockResolvedValue({ id: "b", externalId: "b" });
    auth.authenticated.mockResolvedValue({
      claims: { sub: "b", email, email_verified: true },
    });
    const accept = () => sharing.acceptInvitation({ data: { token } });
    const results = await Promise.allSettled([accept(), accept()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await sharing.getMembers({ data: book })).toEqual({
      role: "VIEWER",
      ownerName: "Owner",
    });
    await expect(
      sharing.inviteViewer({ data: { ...book, email: "x@example.test" } }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      sharing.revokeViewer({ data: { ...book, id: "a" } }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      deleteAccountBook({
        data: { ...book, confirmationName: "household", viewerCount: 1 },
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect(await financialRowCounts("household")).toEqual([1, 2, 1, 1]);
    auth.user.mockResolvedValueOnce({ id: "a", externalId: "a" });
    await sharing.revokeViewer({ data: { ...book, id: "b" } });
    await expect(sharing.getMembers({ data: book })).rejects.toMatchObject({
      isNotFound: true,
    });
    await expect(accept()).rejects.toThrow();
    expect(await db.userAccountBookLink.count()).toBe(1);
  });
  it("rejects a waiting actor after the other Admin demotes them", async () => {
    const outcomes = await race(
      () => demote("a", "b"),
      () => demote("b", "a"),
    );
    expect(outcomes[0].status).toBe("fulfilled");
    expect(outcomes[1]).toMatchObject({
      status: "rejected",
      reason: { status: 403 },
    });
    expect(await activeAdminIds()).toEqual(["a"]);
  });
  it("rejects simultaneous opposite deletions before deleting the remaining identity", async () => {
    const outcomes = await race(
      () => remove("a", "b"),
      () => remove("b", "a"),
    );
    expect(outcomes[0].status).toBe("fulfilled");
    expect(outcomes[1]).toMatchObject({
      status: "rejected",
      reason: { status: 403 },
    });
    expect(auth.deleteLogto).toHaveBeenCalledExactlyOnceWith("b");
    expect(await activeAdminIds()).toEqual(["a"]);
  });
  it("rejects deletion by an actor demoted by the preceding request", async () => {
    const outcomes = await race(
      () => demote("a", "b"),
      () => remove("b", "a"),
    );
    expect(outcomes[1]).toMatchObject({
      status: "rejected",
      reason: { status: 403 },
    });
    expect(auth.deleteLogto).not.toHaveBeenCalled();
    expect(await activeAdminIds()).toEqual(["a"]);
  });
  it("protects self-service deletion after a concurrent demotion leaves one Admin", async () => {
    const outcomes = await race(
      () => demote("a", "b"),
      () => selfDelete("a"),
    );
    expect(outcomes[1]).toMatchObject({
      status: "rejected",
      reason: { message: expect.stringContaining("Appoint another Admin") },
    });
    expect(auth.deleteLogto).not.toHaveBeenCalled();
    expect(await activeAdminIds()).toEqual(["a"]);
  });
  it("rejects role changes to a user whose self-service deletion was reserved first", async () => {
    const outcomes = await race(
      () => selfDelete("b"),
      () => demote("a", "b"),
    );
    expect(outcomes[1].status).toBe("rejected");
    expect(await activeAdminIds()).toEqual(["a"]);
  });
  it("allows only one of two concurrent self-service Admin deletions", async () => {
    const outcomes = await race(
      () => selfDelete("a"),
      () => selfDelete("b"),
    );
    expect(outcomes.map((outcome) => outcome.status)).toEqual([
      "fulfilled",
      "rejected",
    ]);
    expect(await activeAdminIds()).toEqual(["b"]);
    expect(auth.deleteLogto).toHaveBeenCalledExactlyOnceWith("a");
  });
  it("keeps a failed identity deletion reserved and supports retry", async () => {
    auth.deleteLogto.mockRejectedValueOnce(new Error("Logto unavailable"));
    await expect(remove("a", "b")).rejects.toThrow("Logto unavailable");
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: "b" } })).deletionPending,
    ).toBe(true);
    await expect(demote("a", "b")).rejects.toThrow(
      "Cashfolio account deletion is pending",
    );
    await expect(selfDelete("a")).rejects.toThrow("At least one Admin");
    expect(await activeAdminIds()).toEqual(["a"]);
    await remove("a", "b");
    expect(await db.user.findUnique({ where: { id: "b" } })).toBeNull();
  });
  it("retains the reservation if database cleanup fails after Logto deletion", async () => {
    await createBook("private", ["b"]);
    const original = boundary.withAdminMutation;
    const spy = vi
      .spyOn(boundary, "withAdminMutation")
      .mockImplementationOnce(original)
      .mockImplementationOnce((operation) =>
        original(async (tx) => {
          const result = await operation(tx);
          // Fail after cleanup writes to verify a real PostgreSQL rollback.
          await tx.$queryRaw`SELECT 1 / 0`;
          return result;
        }),
      );
    try {
      await expect(remove("a", "b")).rejects.toThrow("division by zero");
    } finally {
      spy.mockRestore();
    }
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: "b" } })).deletionPending,
    ).toBe(true);
    expect(auth.deleteLogto).toHaveBeenCalledExactlyOnceWith("b");
    expect(
      await db.accountBook.findUnique({ where: { id: "private" } }),
    ).not.toBeNull();
    expect(await financialRowCounts("private")).toEqual([1, 2, 1, 1]);
    expect(deleteBookScopedRedisDataForAccountBooks).not.toHaveBeenCalled();
    auth.getLogto.mockResolvedValue(null); // Logto already deleted; confirm by external ID.
    await users.deleteAdminUser({ data: { userId: "b", confirmation: "b" } });
    expect(await db.user.findUnique({ where: { id: "b" } })).toBeNull();
    expect(
      await db.accountBook.findUnique({ where: { id: "private" } }),
    ).toBeNull();
    expect(await financialRowCounts("private")).toEqual([0, 0, 0, 0]);
    expect(
      deleteBookScopedRedisDataForAccountBooks,
    ).toHaveBeenCalledExactlyOnceWith(["private"]);
  });
  it("supports simultaneous idempotent retries of a pending deletion", async () => {
    await db.user.update({
      where: { id: "b" },
      data: { deletionPending: true },
    });
    await createBook("private", ["b"]);
    await withLogtoBarrier(["b", "b"], async (release, deletions) => {
      release(0);
      release(1);
      await Promise.all(deletions);
    });
    expect(await db.user.findUnique({ where: { id: "b" } })).toBeNull();
    expect(await activeAdminIds()).toEqual(["a"]);
    expect(await financialRowCounts("private")).toEqual([0, 0, 0, 0]);
    expect(deleteBookScopedRedisDataForAccountBooks.mock.calls).toEqual([
      [expect.any(Array)],
      [expect.any(Array)],
    ]);
    expect(deleteBookScopedRedisDataForAccountBooks.mock.calls.flat(2)).toEqual(
      ["private"],
    );
  });

  it.each([0, 1])(
    "deletes a shared book when both last members reserve deletion (first completion %i)",
    async (first) => {
      await db.user.updateMany({ data: { roles: [] } });
      await createBook("shared", ["a", "b"]);

      await withLogtoBarrier(["a", "b"], async (release, deletions) => {
        expect(await db.user.count({ where: { deletionPending: true } })).toBe(
          2,
        );
        expect(deleteBookScopedRedisDataForAccountBooks).not.toHaveBeenCalled();
        release(first);
        await deletions[first];
        expect(await financialRowCounts("shared")).toEqual(
          first === 0 ? [0, 0, 0, 0] : [1, 2, 1, 1],
        );
        expect(
          deleteBookScopedRedisDataForAccountBooks,
        ).toHaveBeenCalledExactlyOnceWith(first === 0 ? ["shared"] : []);
        release(1 - first);
        await deletions[1 - first];
      });
      expect(await db.user.count()).toBe(0);
      expect(
        await db.accountBook.findUnique({ where: { id: "shared" } }),
      ).toBeNull();
      expect(await financialRowCounts("shared")).toEqual([0, 0, 0, 0]);
      expect(
        deleteBookScopedRedisDataForAccountBooks.mock.calls.flat(2),
      ).toEqual(["shared"]);
    },
  );

  it("preserves a shared book and its caches when a third member remains", async () => {
    await db.user.updateMany({ data: { roles: [] } });
    await db.user.create({ data: { id: "c", externalId: "c" } });
    await createBook("shared", ["c", "a", "b"]);
    await withLogtoBarrier(["a", "b"], async (release, deletions) => {
      release(0);
      release(1);
      await Promise.all(deletions);
    });
    expect(await db.user.findMany({ select: { id: true } })).toEqual([
      { id: "c" },
    ]);
    expect(
      await db.userAccountBookLink.findMany({
        select: { userId: true, accountBookId: true },
      }),
    ).toEqual([{ userId: "c", accountBookId: "shared" }]);
    expect(await financialRowCounts("shared")).toEqual([1, 2, 1, 1]);
    expect(deleteBookScopedRedisDataForAccountBooks.mock.calls).toEqual([
      [[]],
      [[]],
    ]);
  });

  it("uses current links for books and members added after reservation", async () => {
    await createBook("now-shared", ["b"]);
    await withLogtoBarrier(["b"], async (release, deletions) => {
      await createBook("late-private", ["b"]);
      await db.userAccountBookLink.create({
        data: { userId: "a", accountBookId: "now-shared", role: "VIEWER" },
      });
      release(0);
      await deletions[0];
    });
    expect(await db.accountBook.findMany({ select: { id: true } })).toEqual([]);
    expect(await financialRowCounts("late-private")).toEqual([0, 0, 0, 0]);
    expect(await financialRowCounts("now-shared")).toEqual([0, 0, 0, 0]);
    expect(
      deleteBookScopedRedisDataForAccountBooks,
    ).toHaveBeenCalledExactlyOnceWith(["late-private", "now-shared"]);
  });
  it("preserves deletion of non-Admins and Logto-only users", async () => {
    await db.user.update({ where: { id: "b" }, data: { roles: [] } });
    auth.getLogto.mockResolvedValue(null);
    await users.deleteAdminUser({ data: { userId: "b", confirmation: "b" } });
    await selfDelete("logto-only");
    expect(auth.deleteLogto.mock.calls).toEqual([["b"], ["logto-only"]]);
    expect(await activeAdminIds()).toEqual(["a"]);
  });
  it("returns a readable conflict for final-Admin self-service deletion", async () => {
    await db.user.update({ where: { id: "b" }, data: { roles: [] } });
    auth.authenticated.mockResolvedValue({ claims: { sub: "a" } });
    const response = await deletion.handleUserDeletionRequest(
      new Request("https://example.test/user/delete", { method: "POST" }),
    );
    expect(response.status).toBe(409);
    expect(await response.text()).toContain("Appoint another Admin");
    expect(auth.deleteLogto).not.toHaveBeenCalled();
    expect(auth.session).not.toHaveBeenCalled();
  });
});
