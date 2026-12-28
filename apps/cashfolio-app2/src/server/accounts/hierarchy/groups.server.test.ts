import { describe, expect, test, vi } from "vitest";

const findMany = vi.hoisted(() => vi.fn());

vi.mock("../../../prisma.server", () => ({
  prisma: {
    accountGroup: {
      findMany,
    },
  },
}));

import { getGroupHierarchy } from "./groups.server";

describe("group hierarchy", () => {
  test("loads group hierarchy from prisma", async () => {
    findMany.mockResolvedValueOnce([
      { id: "assets", parentGroupId: null, isActive: true },
      { id: "bank", parentGroupId: "assets", isActive: true },
    ]);

    const result = await getGroupHierarchy("book-1");

    expect(findMany).toHaveBeenCalledWith({
      where: { accountBookId: "book-1" },
      select: { id: true, parentGroupId: true, isActive: true },
    });
    expect(result.get("assets")).toEqual({
      id: "assets",
      parentGroupId: null,
      isActive: true,
    });
    expect(result.get("bank")).toEqual({
      id: "bank",
      parentGroupId: "assets",
      isActive: true,
    });
  });
});
