import { Prisma } from "../../../.prisma-client/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteAccountBook,
  ensureAuthorizedForAccountBookId,
  ensureSameOriginRequestFromServerContext,
  prisma,
  tx,
  resetAccountBookSettingsMocks,
  restoreAccountBookSettingsMocks,
} from "./test-setup";

describe("deleteAccountBook", () => {
  beforeEach(() => {
    resetAccountBookSettingsMocks();
  });

  afterEach(() => {
    restoreAccountBookSettingsMocks();
  });

  it("deletes an account book after exact name confirmation", async () => {
    await deleteAccountBook({
      data: {
        accountBookId: "book-1",
        confirmationName: "My Book",
      },
    });

    expect(ensureSameOriginRequestFromServerContext).toHaveBeenCalledTimes(1);
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith(
      "book-1",
      "OWNER",
    );
    expect(tx.accountBook.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: "book-1" },
      select: { name: true, _count: { select: { userLinks: true } } },
    });
    expect(tx.accountBook.delete).toHaveBeenCalledWith({
      where: { id: "book-1" },
    });
  });

  it("trims account book delete confirmation without relying on unique names", async () => {
    await deleteAccountBook({
      data: {
        accountBookId: "book-1",
        confirmationName: "  My Book  ",
      },
    });

    expect(tx.accountBook.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: "book-1" },
      select: { name: true, _count: { select: { userLinks: true } } },
    });
    expect(tx.accountBook.delete).toHaveBeenCalledWith({
      where: { id: "book-1" },
    });
  });

  it("refuses to delete a newly shared book with a stale warning", async () => {
    tx.accountBook.findUniqueOrThrow.mockResolvedValueOnce({
      name: "My Book",
      _count: { userLinks: 2 },
    });
    await expect(
      deleteAccountBook({
        data: {
          accountBookId: "book-1",
          confirmationName: "My Book",
          viewerCount: 0,
        },
      }),
    ).rejects.toEqual({ code: "account_book_membership_changed" });
    expect(tx.accountBook.delete).not.toHaveBeenCalled();
  });
  it("rejects missing account book delete confirmation", async () => {
    await expect(
      deleteAccountBook({
        data: {
          accountBookId: "book-1",
          confirmationName: "",
        },
      }),
    ).rejects.toEqual({
      code: "accountConstraint",
      issue: "confirmationRequired",
    });

    expect(tx.accountBook.delete).not.toHaveBeenCalled();
  });

  it("rejects mismatched account book delete confirmation", async () => {
    await expect(
      deleteAccountBook({
        data: {
          accountBookId: "book-1",
          confirmationName: "my book",
        },
      }),
    ).rejects.toEqual({
      code: "accountConstraint",
      issue: "confirmationMismatch",
    });

    expect(tx.accountBook.delete).not.toHaveBeenCalled();
  });
  it("retries the locked delete transaction after a conflict", async () => {
    tx.accountBook.delete.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("deadlock", {
        code: "P2034",
        clientVersion: "test",
      }),
    );
    await deleteAccountBook({
      data: { accountBookId: "book-1", confirmationName: "My Book" },
    });
    expect(tx.accountBook.delete).toHaveBeenCalledTimes(2);
    expect(tx.accountBook.findUniqueOrThrow).toHaveBeenCalledTimes(2);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(2);
    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledOnce();
    expect(ensureSameOriginRequestFromServerContext).toHaveBeenCalledOnce();
  });
});

vi.mock("node:timers/promises", () => ({
  setTimeout: vi.fn().mockResolvedValue(undefined),
}));
