import { Prisma } from "../.prisma-client/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ensureAuthenticated = vi.hoisted(() => vi.fn());
const resolveRequestLanguage = vi.hoisted(() => vi.fn());
vi.mock("@/users/request-language.server", () => ({ resolveRequestLanguage }));
const deleteLogtoUser = vi.hoisted(() => vi.fn());
const destroyLogtoSession = vi.hoisted(() => vi.fn());
const deleteBookScopedRedisDataForAccountBooks = vi.hoisted(() => vi.fn());

const tx = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
    deleteMany: vi.fn(),
  },
  accountBook: {
    findMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  authSubjectRevocation: { createMany: vi.fn() },
  $executeRaw: vi.fn(),
  $queryRaw: vi.fn(),
}));

const prisma = vi.hoisted(() => ({
  user: {
    findUnique: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock("@/auth/functions.server", () => ({
  ensureAuthenticated,
}));

vi.mock("@/auth/logto-management.server", () => ({
  deleteLogtoUser,
}));

vi.mock("@/auth/logto.server", () => ({
  destroyLogtoSession,
}));

vi.mock("@/prisma.server", () => ({
  prisma,
}));

vi.mock("./user-deletion-redis.server", () => ({
  deleteBookScopedRedisDataForAccountBooks,
}));

import { planUserDeletionFromLinks } from "./user-deletion-plan";
import {
  deleteApplicationUserData,
  deleteAuthenticatedUser,
  getUserDeletionPreview,
  handleUserDeletionRequest,
} from "./user-deletion.server";

function createAccountBookLink(args: {
  id: string;
  name: string;
  userLinkCount: number;
  role?: "OWNER" | "VIEWER";
}) {
  return {
    role: args.role ?? ("OWNER" as const),
    accountBookId: args.id,
    accountBook: {
      id: args.id,
      name: args.name,
      _count: {
        userLinks: args.userLinkCount,
      },
    },
  };
}

describe("user deletion", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("BASE_URL", "https://example.test");
    resolveRequestLanguage.mockResolvedValue("en");
    ensureAuthenticated.mockResolvedValue({
      isAuthenticated: true,
      claims: {
        sub: "logto-user-1",
        email: "user@example.test",
      },
    });
    tx.$executeRaw.mockResolvedValue(0);
    tx.$queryRaw.mockResolvedValue([]);
    tx.user.findUnique.mockImplementation(async (args) => {
      const user = await prisma.user.findUnique(args);
      return user
        ? {
            ...user,
            roles: user.roles ?? [],
            deletionPending: user.deletionPending ?? true,
          }
        : null;
    });
    tx.user.update.mockResolvedValue({});
    prisma.$transaction.mockImplementation(async (callback) => callback(tx));
    tx.user.deleteMany.mockResolvedValue({ count: 1 });
    tx.accountBook.findMany.mockResolvedValue([{ id: "book-1" }]);
    tx.accountBook.deleteMany.mockResolvedValue({ count: 1 });
    deleteBookScopedRedisDataForAccountBooks.mockResolvedValue(undefined);
    deleteLogtoUser.mockResolvedValue(undefined);
    destroyLogtoSession.mockResolvedValue(undefined);
  });

  afterEach(() => vi.unstubAllEnvs());

  it("destroys the session and redirects successful POST to canonical success", async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    const response = await handleUserDeletionRequest(
      new Request("https://example.test/user/delete", {
        method: "POST",
        headers: { origin: "https://example.test" },
      }),
    );
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/user/delete?deleted=1");
    expect(deleteLogtoUser).toHaveBeenCalledExactlyOnceWith("logto-user-1");
    expect(destroyLogtoSession).toHaveBeenCalledOnce();
    expect(destroyLogtoSession.mock.invocationCallOrder[0]).toBeGreaterThan(
      deleteLogtoUser.mock.invocationCallOrder[0],
    );
  });

  it.each([
    ['[["other",2]]', "another book became shared"],
    ['[["home",1]]', "a new Viewer joined"],
  ])("blocks a stale deletion preview %s when %s", async (sharedBookImpact) => {
    resolveRequestLanguage.mockResolvedValue("de");
    prisma.user.findUnique.mockResolvedValue({
      id: "owner",
      deletionPending: false,
      accountBookLinks: [
        createAccountBookLink({ id: "home", name: "Home", userLinkCount: 3 }),
      ],
    });
    const response = await handleUserDeletionRequest(
      new Request("https://example.test/user/delete", {
        method: "POST",
        headers: { origin: "https://example.test" },
        body: new URLSearchParams({ sharedBookImpact }),
      }),
    );
    expect(response.status).toBe(409);
    expect(response.headers.get("content-language")).toBe("de");
    expect(await response.text()).toContain(
      "Die Freigaben haben sich geändert",
    );
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(deleteLogtoUser).not.toHaveBeenCalled();
    expect(destroyLogtoSession).not.toHaveBeenCalled();
  });

  it("rejects cross-origin POST before authentication or deletion", async () => {
    await expect(
      handleUserDeletionRequest(
        new Request("https://example.test/user/delete", {
          method: "POST",
          headers: { origin: "https://other.test" },
        }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(ensureAuthenticated).not.toHaveBeenCalled();
    expect(deleteLogtoUser).not.toHaveBeenCalled();
    expect(destroyLogtoSession).not.toHaveBeenCalled();
  });

  it.each([
    ["en", "Appoint another Admin"],
    ["de", "Administratorrechte"],
  ])(
    "preserves the final Admin's session and explains the conflict in %s",
    async (language, message) => {
      resolveRequestLanguage.mockResolvedValue(language);
      prisma.user.findUnique.mockResolvedValue({
        id: "last-admin",
        roles: ["ADMIN"],
        deletionPending: false,
      });
      tx.user.count.mockResolvedValue(0);
      const response = await handleUserDeletionRequest(
        new Request("https://example.test/user/delete", {
          method: "POST",
          headers: { origin: "https://example.test" },
        }),
      );
      expect(response.status).toBe(409);
      expect(await response.text()).toContain(message);
      expect(deleteLogtoUser).not.toHaveBeenCalled();
      expect(destroyLogtoSession).not.toHaveBeenCalled();
      expect(tx.authSubjectRevocation.createMany).not.toHaveBeenCalled();
    },
  );

  it("reserves a hashed subject even when the application User is already absent", async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await deleteAuthenticatedUser();
    expect(tx.authSubjectRevocation.createMany).toHaveBeenCalledWith({
      data: [{ subjectHash: expect.stringMatching(/^[a-f0-9]{64}$/) }],
      skipDuplicates: true,
    });
    expect(
      tx.authSubjectRevocation.createMany.mock.invocationCallOrder[0],
    ).toBeLessThan(deleteLogtoUser.mock.invocationCallOrder[0]);
  });

  it("warns about every Viewer of a shared book owned by this user", () => {
    const plan = planUserDeletionFromLinks([
      createAccountBookLink({
        id: "shared",
        name: "Household",
        role: "OWNER",
        userLinkCount: 3,
      }),
    ]);
    expect(plan.accountBooksToDelete).toEqual([
      { id: "shared", name: "Household", viewerCount: 2 },
    ]);
    expect(plan.accountBooksToUnlink).toEqual([]);
  });
  it("deletes owned books and leaves books viewed by the user", () => {
    const plan = planUserDeletionFromLinks([
      createAccountBookLink({
        id: "book-1",
        name: "Private Book",
        userLinkCount: 1,
      }),
      createAccountBookLink({
        id: "book-2",
        name: "Shared Book",
        role: "VIEWER",
        userLinkCount: 2,
      }),
    ]);

    expect(plan).toEqual({
      accountBooksToDelete: [
        { id: "book-1", name: "Private Book", viewerCount: 0 },
      ],
      accountBooksToUnlink: [{ id: "book-2", name: "Shared Book" }],
    });
  });

  it("leaves the unnamed account warning to the viewer's language", async () => {
    ensureAuthenticated.mockResolvedValue({ claims: { sub: "logto-user-1" } });
    prisma.user.findUnique.mockResolvedValue(null);
    expect((await getUserDeletionPreview()).displayName).toBeNull();
  });

  it("returns a deletion preview for the authenticated user", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      accountBookLinks: [
        createAccountBookLink({
          id: "book-1",
          name: "Private Book",
          userLinkCount: 1,
        }),
        createAccountBookLink({
          id: "book-2",
          name: "Shared Book",
          role: "VIEWER",
          userLinkCount: 2,
        }),
      ],
    });

    await expect(getUserDeletionPreview()).resolves.toEqual({
      displayName: "user@example.test",
      accountBooksToDelete: [
        { id: "book-1", name: "Private Book", viewerCount: 0 },
      ],
      accountBooksToUnlink: [{ id: "book-2", name: "Shared Book" }],
    });
  });

  it("deletes only books owned by this user, including shared books", async () => {
    prisma.user.findUnique.mockResolvedValue({
      accountBookLinks: [
        { accountBookId: "book-2", role: "VIEWER" },
        { accountBookId: "book-1", role: "OWNER" },
      ],
    });
    await expect(
      deleteApplicationUserData({ externalId: "logto-user-1" }),
    ).resolves.toEqual(["book-1"]);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
      tx.user.findUnique.mock.invocationCallOrder[0],
    );
    expect(tx.$queryRaw.mock.invocationCallOrder[2]).toBeLessThan(
      tx.user.deleteMany.mock.invocationCallOrder[0],
    );
    expect(tx.accountBook.deleteMany.mock.invocationCallOrder[0]).toBeLessThan(
      tx.user.deleteMany.mock.invocationCallOrder[0],
    );
    expect(tx.user.deleteMany).toHaveBeenCalledWith({
      where: { externalId: "logto-user-1" },
    });
    expect(tx.accountBook.deleteMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["book-1"] },
      },
    });
  });

  it("cleans Redis for actually deleted books only after database commit", async () => {
    let committed = false;
    prisma.$transaction.mockImplementation(async (callback) => {
      committed = false;
      const result = await callback(tx);
      committed = true;
      return result;
    });
    deleteBookScopedRedisDataForAccountBooks.mockImplementation(async () => {
      expect(committed).toBe(true);
      expect(tx.accountBook.deleteMany).toHaveBeenCalledOnce();
    });
    prisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      accountBookLinks: [
        createAccountBookLink({
          id: "book-1",
          name: "Private Book",
          userLinkCount: 1,
        }),
        createAccountBookLink({
          id: "book-2",
          name: "Shared Book",
          role: "VIEWER",
          userLinkCount: 2,
        }),
      ],
    });

    await deleteAuthenticatedUser();

    expect(deleteBookScopedRedisDataForAccountBooks).toHaveBeenCalledWith([
      "book-1",
    ]);
    expect(tx.user.deleteMany).toHaveBeenCalledWith({
      where: { externalId: "logto-user-1" },
    });
    expect(tx.accountBook.deleteMany).toHaveBeenCalledWith({
      where: {
        id: { in: ["book-1"] },
      },
    });
    expect(deleteLogtoUser).toHaveBeenCalledWith("logto-user-1");
  });

  it("returns no deleted books when the user is already gone", async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      deleteApplicationUserData({ externalId: "missing" }),
    ).resolves.toEqual([]);
    expect(tx.user.deleteMany).not.toHaveBeenCalled();
    expect(tx.accountBook.deleteMany).not.toHaveBeenCalled();
  });

  it("requires a deletion reservation before removing application data", async () => {
    prisma.user.findUnique.mockResolvedValue({ deletionPending: false });
    await expect(
      deleteApplicationUserData({ externalId: "logto-user-1" }),
    ).rejects.toThrow("Cashfolio account deletion is pending");
    expect(tx.user.deleteMany).not.toHaveBeenCalled();
  });

  it("deletes a user without books without searching for unrelated orphans", async () => {
    prisma.user.findUnique.mockResolvedValue({ accountBookLinks: [] });
    await expect(
      deleteApplicationUserData({ externalId: "logto-user-1" }),
    ).resolves.toEqual([]);
    expect(tx.user.deleteMany).toHaveBeenCalledOnce();
    expect(tx.accountBook.findMany).not.toHaveBeenCalled();
  });

  it("preserves books that still have members", async () => {
    prisma.user.findUnique.mockResolvedValue({
      accountBookLinks: [{ accountBookId: "shared", role: "VIEWER" }],
    });
    tx.accountBook.findMany.mockResolvedValue([]);
    await expect(
      deleteApplicationUserData({ externalId: "logto-user-1" }),
    ).resolves.toEqual([]);
    expect(tx.accountBook.deleteMany).not.toHaveBeenCalled();
  });

  it("does not clean Redis when database cleanup rolls back", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      accountBookLinks: [{ accountBookId: "book-1", role: "OWNER" }],
    });
    prisma.$transaction
      .mockImplementationOnce(async (callback) => callback(tx))
      .mockImplementationOnce(async (callback) => {
        await callback(tx);
        throw new Error("commit failed");
      });
    await expect(deleteAuthenticatedUser()).rejects.toThrow("commit failed");
    expect(deleteBookScopedRedisDataForAccountBooks).not.toHaveBeenCalled();
  });
  it("retries rolled-back user deletion without repeating Redis or Logto effects", async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: "user-1",
      accountBookLinks: [
        createAccountBookLink({
          id: "book-1",
          name: "Private Book",
          userLinkCount: 1,
        }),
      ],
    });
    tx.accountBook.deleteMany.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("deadlock", {
        code: "P2034",
        clientVersion: "test",
      }),
    );
    await deleteAuthenticatedUser();
    expect(prisma.$transaction).toHaveBeenCalledTimes(3);
    expect(tx.accountBook.deleteMany).toHaveBeenCalledTimes(2);
    expect(tx.user.deleteMany).toHaveBeenCalledOnce();
    expect(ensureAuthenticated).toHaveBeenCalledOnce();
    expect(deleteBookScopedRedisDataForAccountBooks).toHaveBeenCalledOnce();
    expect(deleteLogtoUser).toHaveBeenCalledExactlyOnceWith("logto-user-1");
    expect(destroyLogtoSession).not.toHaveBeenCalled();
  });
});

vi.mock("node:timers/promises", () => ({
  setTimeout: vi.fn().mockResolvedValue(undefined),
}));
