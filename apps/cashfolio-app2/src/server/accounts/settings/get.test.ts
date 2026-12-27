import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  ensureAuthorizedForAccountBookId,
  getAccountBookSettings,
  prisma,
  resetAccountBookSettingsMocks,
  restoreAccountBookSettingsMocks,
} from "./test-setup";

describe("getAccountBookSettings", () => {
  beforeEach(() => {
    resetAccountBookSettingsMocks();
  });

  afterEach(() => {
    restoreAccountBookSettingsMocks();
  });

  it("excludes membership counts from Viewer settings", async () => {
    ensureAuthorizedForAccountBookId.mockResolvedValueOnce({ role: "VIEWER" });
    const result = await getAccountBookSettings({
      data: { accountBookId: "book-1" },
    });
    expect(result).not.toHaveProperty("viewerCount");
    expect(
      prisma.accountBook.findUniqueOrThrow.mock.calls[0][0].select,
    ).not.toHaveProperty("_count");
  });
  it("loads account-book settings", async () => {
    const result = await getAccountBookSettings({
      data: { accountBookId: "book-1" },
    });

    expect(ensureAuthorizedForAccountBookId).toHaveBeenCalledWith("book-1");
    expect(prisma.accountBook.findUniqueOrThrow).toHaveBeenCalledWith({
      where: { id: "book-1" },
      select: {
        _count: { select: { userLinks: true } },
        id: true,
        name: true,
        referenceCurrency: true,
        startDate: true,
      },
    });
    expect(result).toEqual({
      viewerCount: 0,
      id: "book-1",
      name: "My Book",
      referenceCurrency: "CHF",
      startDate: "2026-01-03T00:00:00.000Z",
    });
  });
});
