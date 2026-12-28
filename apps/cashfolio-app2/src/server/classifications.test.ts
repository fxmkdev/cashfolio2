import { RESOURCE_LIMITS } from "../shared/resources/resource-limits";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mocks, nodes } from "./classifications.test-support";
import {
  getAssetClasses,
  getAssetClassNodes,
  saveAssetClass,
  deleteAssetClass,
} from "./classifications";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.lock.mockImplementation(async (_book, fn) => fn(mocks.tx));
  mocks.tx.accountBook.findUniqueOrThrow.mockResolvedValue({
    periodCacheRevision: "original",
  });
  mocks.tx.classificationNode.findMany.mockResolvedValue(nodes);
  mocks.tx.classificationNode.findUnique.mockResolvedValue(nodes[0]);
});
describe("classification endpoints", () => {
  it("loads only book-scoped node metadata for shared selectors", async () => {
    await expect(
      getAssetClassNodes({ data: { accountBookId: "book" } }),
    ).resolves.toEqual(nodes.map((n) => ({ ...n, nameTranslations: {} })));
    expect(mocks.authorize).toHaveBeenCalledWith("book");
    expect(mocks.tx.classificationNode.findMany).toHaveBeenCalledWith({
      where: { accountBookId: "book", schemeId: "assetClass" },
      select: {
        id: true,
        name: true,
        nameTranslations: true,
        usesDefaultName: true,
        parentId: true,
        sortOrder: true,
      },
    });
  });
  it("rejects unauthorized metadata reads before querying nodes", async () => {
    mocks.authorize.mockRejectedValueOnce(new Error("Denied"));
    await expect(
      getAssetClassNodes({ data: { accountBookId: "foreign" } }),
    ).rejects.toThrow("Denied");
    expect(mocks.tx.classificationNode.findMany).not.toHaveBeenCalled();
  });
  it("applies shared name, identifier, and bulk limits before mutation", () => {
    expect(() =>
      saveAssetClass({
        data: {
          accountBookId: "book",
          name: "x".repeat(RESOURCE_LIMITS.name + 1),
          parentId: null,
        },
      }),
    ).toThrow("cannot exceed");
    expect(() =>
      saveAssetClass({
        data: {
          accountBookId: "book",
          name: "Class",
          parentId: "x".repeat(RESOURCE_LIMITS.identifier + 1),
        },
      }),
    ).toThrow("cannot exceed");
    expect(mocks.guard).not.toHaveBeenCalled();
    expect(mocks.lock).not.toHaveBeenCalled();
  });
  it("authorizes reads and returns active/archived assignment counts", async () => {
    mocks.tx.classificationNode.findMany.mockResolvedValue([
      {
        ...nodes[0],
        assignments: [
          { account: { isActive: true } },
          { account: { isActive: false } },
        ],
      },
    ]);
    await expect(
      getAssetClasses({ data: { accountBookId: "book" } }),
    ).resolves.toEqual([
      { ...nodes[0], nameTranslations: {}, activeCount: 1, archivedCount: 1 },
    ]);
    expect(mocks.authorize).toHaveBeenCalledWith("book");
    expect(mocks.tx.classificationNode.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { accountBookId: "book", schemeId: "assetClass" },
      }),
    );
  });
  it("creates a child and invalidates only after the serialized write succeeds", async () => {
    await saveAssetClass({
      data: { accountBookId: "book", name: "  Swiss  ", parentId: "equities" },
    });
    expect(mocks.guard).toHaveBeenCalledWith("book");
    expect(mocks.lock).toHaveBeenCalledWith("book", expect.any(Function));
    expect(mocks.tx.classificationNode.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: expect.any(String),
        name: "Swiss",
        usesDefaultName: false,
        parentId: "equities",
        schemeId: "assetClass",
        accountBookId: "book",
        sortOrder: 0,
      }),
    });
    expect(mocks.invalidate).toHaveBeenCalledWith("book");
  });
  it("renames/reparents an existing class without replacing its ID", async () => {
    await saveAssetClass({
      data: {
        accountBookId: "book",
        id: "cash",
        name: "Cash Holdings",
        parentId: "equities",
      },
    });
    expect(mocks.tx.classificationNode.update).toHaveBeenCalledWith({
      where: {
        id_schemeId_accountBookId: {
          id: "cash",
          schemeId: "assetClass",
          accountBookId: "book",
        },
      },
      data: {
        name: "Cash Holdings",
        nameTranslations: {},
        usesDefaultName: false,
        parentId: "equities",
        sortOrder: 0,
      },
    });
  });
  it("saves a translation without changing the stored name and trims blank overrides", async () => {
    await saveAssetClass({
      data: {
        accountBookId: "book",
        id: nodes[0].id,
        nameAction: "rename",
        name: nodes[0].name,
        parentId: null,
        nameTranslations: { es: "  Acciones ", de: " " },
      },
    });
    expect(mocks.tx.classificationNode.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: nodes[0].name,
          usesDefaultName: false,
          nameTranslations: { es: "Acciones" },
        }),
      }),
    );
  });
  const builtIn = { ...nodes[0], id: "EQUITIES", usesDefaultName: true };
  const target = { accountBookId: "book", id: builtIn.id };
  it.each([true, false])(
    "preserves usesDefaultName=%s on explicit and legacy moves",
    async (usesDefaultName) => {
      mocks.tx.classificationNode.findMany.mockResolvedValue([
        { ...builtIn, usesDefaultName },
        nodes[1],
      ]);
      for (const input of [
        { nameAction: "keep" },
        { name: "Equities" },
      ] as const) {
        await saveAssetClass({
          data: { ...target, parentId: "cash", ...input },
        });
        expect(mocks.tx.classificationNode.update).toHaveBeenLastCalledWith(
          expect.objectContaining({
            data: {
              name: "Equities",
              nameTranslations: {},
              usesDefaultName,
              parentId: "cash",
              sortOrder: 0,
            },
          }),
        );
      }
    },
  );
  it("marks an explicit rename as custom even when the English text stays the same", async () => {
    mocks.tx.classificationNode.findMany.mockResolvedValue([builtIn]);
    await saveAssetClass({
      data: {
        ...target,
        nameAction: "rename",
        name: "Equities",
        parentId: null,
      },
    });
    expect(mocks.tx.classificationNode.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: "Equities",
          nameTranslations: {},
          usesDefaultName: false,
          parentId: null,
          sortOrder: 0,
        },
      }),
    );
    expect(mocks.invalidate).toHaveBeenCalledWith("book");
  });
  it.each(["My Shares", "Equities"])(
    "restores %s by ID without moving it",
    async (name) => {
      mocks.tx.classificationNode.findMany.mockResolvedValue([
        {
          ...builtIn,
          name,
          usesDefaultName: false,
          parentId: "cash",
          sortOrder: 7,
        },
        nodes[1],
      ]);
      await saveAssetClass({ data: { ...target, nameAction: "restore" } });
      expect(mocks.tx.classificationNode.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            name: "Equities",
            nameTranslations: {},
            usesDefaultName: true,
            parentId: "cash",
            sortOrder: 7,
          },
        }),
      );
      expect(mocks.invalidate).toHaveBeenCalledWith("book");
    },
  );
  it("rejects restoration of unknown IDs, custom classes and duplicate sibling names", async () => {
    const restore = (id: string) =>
      saveAssetClass({
        data: { accountBookId: "book", id, nameAction: "restore" },
      });
    await expect(restore("deleted")).rejects.toEqual({
      code: "assetClassMissing",
    });
    await expect(restore("equities")).rejects.toEqual({
      code: "assetClassNoDefault",
    });
    mocks.tx.classificationNode.findMany.mockResolvedValue([
      { ...builtIn, name: "Shares", usesDefaultName: false },
      nodes[0],
    ]);
    await expect(restore(builtIn.id)).rejects.toMatchObject({
      code: "assetClassNameConflict",
      language: "en",
    });
    expect(mocks.tx.classificationNode.update).not.toHaveBeenCalled();
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
  it("checks the delete revision under the lock before changing assignments", async () => {
    mocks.tx.accountBook.findUniqueOrThrow.mockResolvedValue({
      periodCacheRevision: "restored",
    });
    await expect(
      deleteAssetClass({
        data: {
          accountBookId: "book",
          id: "PRIVATE_EQUITY",
          replacementId: null,
          deleteRevision: "original",
        },
      }),
    ).rejects.toEqual({ code: "assetClassDeleteStale" });
    expect(mocks.tx.accountBook.findUniqueOrThrow).toHaveBeenCalledAfter(
      mocks.lock,
    );
    expect(mocks.tx.accountClassification.deleteMany).not.toHaveBeenCalled();
    expect(mocks.tx.accountClassification.createMany).not.toHaveBeenCalled();
    expect(mocks.tx.classificationNode.delete).not.toHaveBeenCalled();
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
  it.each(["cash", null])(
    "restores and moves with one write to %s",
    async (parentId) => {
      mocks.tx.classificationNode.findMany.mockResolvedValue([
        {
          ...builtIn,
          name: "Portfolio",
          usesDefaultName: false,
          parentId: parentId === null ? "cash" : null,
        },
        nodes[1],
      ]);
      await saveAssetClass({
        data: { ...target, nameAction: "restore", parentId },
      });
      expect(
        mocks.tx.classificationNode.update,
      ).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          data: {
            name: "Equities",
            nameTranslations: {},
            usesDefaultName: true,
            parentId,
            sortOrder: parentId === null ? 2 : 0,
          },
        }),
      );
      expect(mocks.invalidate).toHaveBeenCalledOnce();
    },
  );
  it("checks the restored name at the destination and leaves the original intact on failure", async () => {
    vi.stubEnv("ENABLED_UI_LANGUAGES", "en,de");
    try {
      mocks.tx.classificationNode.findMany.mockResolvedValue([
        { ...builtIn, name: "Portfolio", usesDefaultName: false },
        nodes[1],
        { ...nodes[0], name: "Aktien", parentId: "cash" },
      ]);
      const restore = () =>
        saveAssetClass({
          data: { ...target, nameAction: "restore", parentId: "cash" },
        });
      await expect(restore()).rejects.toEqual({
        code: "assetClassNameConflict",
        name: "Aktien",
        defaultId: "EQUITIES",
        language: "de",
      });
      expect(mocks.tx.classificationNode.update).not.toHaveBeenCalled();
      expect(mocks.invalidate).not.toHaveBeenCalled();
      vi.stubEnv("ENABLED_UI_LANGUAGES", "en");
      await restore();
      expect(mocks.tx.classificationNode.update).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllEnvs();
    }
  });
  it.each(["cash", null])(
    "reassigns all accounts before deleting a leaf (%s)",
    async (replacementId) => {
      mocks.tx.classificationNode.findUnique.mockResolvedValueOnce({
        ...nodes[0],
        children: [],
        assignments: [{ accountId: "active" }, { accountId: "archived" }],
      });
      await deleteAssetClass({
        data: {
          deleteRevision: "original",
          accountBookId: "book",
          id: "equities",
          replacementId,
        },
      });
      expect(mocks.tx.accountClassification.deleteMany).toHaveBeenCalledWith({
        where: {
          accountBookId: "book",
          schemeId: "assetClass",
          accountId: { in: ["active", "archived"] },
        },
      });
      if (replacementId)
        expect(mocks.tx.accountClassification.createMany).toHaveBeenCalledWith({
          data: ["active", "archived"].map((accountId) => ({
            accountId,
            accountBookId: "book",
            schemeId: "assetClass",
            nodeId: "cash",
          })),
        });
      else
        expect(
          mocks.tx.accountClassification.createMany,
        ).not.toHaveBeenCalled();
      expect(mocks.tx.classificationNode.delete).toHaveBeenCalled();
    },
  );
  it("rejects deletion of a parent and stale replacements without writes", async () => {
    mocks.tx.classificationNode.findUnique.mockResolvedValueOnce({
      ...nodes[0],
      children: [{ id: "child" }],
      assignments: [],
    });
    await expect(
      deleteAssetClass({
        data: {
          deleteRevision: "original",
          accountBookId: "book",
          id: "equities",
          replacementId: null,
        },
      }),
    ).rejects.toEqual({ code: "assetClassHasChildren" });
    mocks.tx.classificationNode.findUnique
      .mockResolvedValueOnce({
        ...nodes[0],
        children: [],
        assignments: [{ accountId: "a" }],
      })
      .mockResolvedValueOnce(null);
    await expect(
      deleteAssetClass({
        data: {
          deleteRevision: "original",
          accountBookId: "book",
          id: "equities",
          replacementId: "deleted",
        },
      }),
    ).rejects.toThrow("no longer available");
    expect(mocks.tx.accountClassification.deleteMany).not.toHaveBeenCalled();
    expect(mocks.tx.classificationNode.delete).not.toHaveBeenCalled();
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
  it("rejects unauthorized writes before entering the transaction", async () => {
    mocks.guard.mockRejectedValueOnce(new Error("Denied"));
    await expect(
      saveAssetClass({
        data: { accountBookId: "other", name: "Class", parentId: null },
      }),
    ).rejects.toThrow("Denied");
    expect(mocks.lock).not.toHaveBeenCalled();
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
  it("keeps cache invalidation out of rolled-back failures", async () => {
    mocks.tx.classificationNode.create.mockRejectedValueOnce(
      new Error("Write failed"),
    );
    await expect(
      saveAssetClass({
        data: { accountBookId: "book", name: "New", parentId: null },
      }),
    ).rejects.toThrow("Write failed");
    expect(mocks.invalidate).not.toHaveBeenCalled();
  });
  it("rejects missing replacement decisions and stale node edits", async () => {
    expect(() =>
      deleteAssetClass({
        data: {
          deleteRevision: "original",
          accountBookId: "book",
          id: "equities",
        } as never,
      }),
    ).toThrow();
    await expect(
      saveAssetClass({
        data: {
          accountBookId: "book",
          id: "deleted",
          name: "New",
          parentId: null,
        },
      }),
    ).rejects.toEqual({ code: "assetClassMissing" });
  });
});
