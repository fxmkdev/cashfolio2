import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountType, Unit } from "../../.prisma-client/enums";
import {
  createAccountGroup,
  invalidatePeriodBaseDataCacheForAccountBook,
  resetAccountGroup,
  tx,
  updateAccountGroup,
  validateAccountGroupInput,
} from "./accounts-mutations.test-support";

describe("createAccountGroup", () => {
  beforeEach(resetAccountGroup);

  it("stores translations on a category group", async () => {
    await createAccountGroup({
      data: {
        accountBookId: "book-1",
        name: "Wohnen",
        nameTranslations: { es: "Vivienda" },
        type: "EQUITY",
        equityAccountSubtype: "EXPENSE",
      },
    });
    expect(tx.accountGroup.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Wohnen",
          nameTranslations: { es: "Vivienda" },
        }),
      }),
    );
  });
  it("defaults new groups to active when isActive is omitted", async () => {
    await createAccountGroup({
      data: {
        accountBookId: "book-1",
        name: "Group",
        type: AccountType.BALANCE,
      },
    });

    expect(tx.accountGroup.create).toHaveBeenCalledWith({
      data: {
        accountBookId: "book-1",
        name: "Group",
        type: AccountType.BALANCE,
        equityAccountSubtype: undefined,
        isActive: true,
        parentGroupId: undefined,
        sortOrder: null,
        isCashAccount: false,
      },
    });
    expect(invalidatePeriodBaseDataCacheForAccountBook).toHaveBeenCalledWith(
      "book-1",
    );
  });

  it("creates archived groups when isActive is false", async () => {
    await createAccountGroup({
      data: {
        accountBookId: "book-1",
        name: "Archived Group",
        type: AccountType.BALANCE,
        parentGroupId: "parent-1",
        sortOrder: 2,
        isActive: false,
      },
    });

    expect(tx.accountGroup.create).toHaveBeenCalledWith({
      data: {
        accountBookId: "book-1",
        name: "Archived Group",
        type: AccountType.BALANCE,
        equityAccountSubtype: undefined,
        isActive: false,
        parentGroupId: "parent-1",
        sortOrder: 2,
        isCashAccount: false,
      },
    });
    expect(invalidatePeriodBaseDataCacheForAccountBook).toHaveBeenCalledWith(
      "book-1",
    );
  });

  it("creates root cash groups", async () => {
    await createAccountGroup({
      data: {
        accountBookId: "book-1",
        name: "Cash",
        type: AccountType.BALANCE,
        isCashAccount: true,
      },
    });

    expect(validateAccountGroupInput).toHaveBeenCalledWith(
      expect.objectContaining({ isCashAccount: true }),
      [],
    );
    expect(tx.accountGroup.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: "Cash",
        isCashAccount: true,
      }),
    });
  });

  it("inherits cash status from parent groups when creating nested groups", async () => {
    tx.accountGroup.findUniqueOrThrow.mockResolvedValueOnce({
      type: AccountType.BALANCE,
      equityAccountSubtype: null,
      isActive: true,
      isCashAccount: true,
    });

    await createAccountGroup({
      data: {
        accountBookId: "book-1",
        name: "Wallets",
        type: AccountType.BALANCE,
        parentGroupId: "cash-parent",
        isCashAccount: false,
      },
    });

    expect(tx.accountGroup.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        parentGroupId: "cash-parent",
        isCashAccount: true,
      }),
    });
  });

  it("checks translations against the current siblings when the parent is omitted", async () => {
    const validation = await vi.importActual<
      typeof import("../../shared/accounts/account-validation")
    >("../../shared/accounts/account-validation");
    validateAccountGroupInput.mockImplementationOnce(
      validation.validateAccountGroupInput,
    );
    tx.accountGroup.findUniqueOrThrow.mockResolvedValueOnce({
      type: AccountType.BALANCE,
      equityAccountSubtype: null,
      isActive: true,
      isCashAccount: false,
      parentGroupId: "parent",
    });
    tx.accountGroup.findMany.mockImplementationOnce(async ({ where }) =>
      where.parentGroupId === "parent"
        ? [{ name: "Housing", nameTranslations: { es: "Vivienda" } }]
        : [],
    );
    await expect(
      updateAccountGroup({
        data: {
          id: "group-1",
          accountBookId: "book-1",
          name: "Home",
          type: AccountType.BALANCE,
          nameTranslations: { es: "Vivienda" },
        },
      }),
    ).rejects.toMatchObject({
      code: "accountConstraint",
      issue: "duplicateGroup",
    });
    expect(tx.accountGroup.update).not.toHaveBeenCalled();
  });

  it.each([
    [undefined, "parent"],
    [null, null],
  ] as const)(
    "uses the same parent for validation and persistence when passed %s",
    async (parentGroupId, expected) => {
      tx.accountGroup.findUniqueOrThrow.mockResolvedValueOnce({
        type: AccountType.BALANCE,
        equityAccountSubtype: null,
        isActive: true,
        isCashAccount: false,
        parentGroupId: "parent",
      });
      await updateAccountGroup({
        data: {
          id: "group-1",
          accountBookId: "book-1",
          name: "Home",
          type: AccountType.BALANCE,
          parentGroupId,
        },
      });
      expect(tx.accountGroup.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            parentGroupId: expected,
            id: { not: "group-1" },
          }),
        }),
      );
      expect(tx.accountGroup.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ parentGroupId: expected }),
        }),
      );
    },
  );

  it("cascades group cash status when updating groups", async () => {
    await updateAccountGroup({
      data: {
        id: "group-1",
        accountBookId: "book-1",
        name: "Cash",
        type: AccountType.BALANCE,
        isCashAccount: true,
      },
    });

    expect(tx.accountGroup.update).toHaveBeenCalledWith({
      where: {
        id_accountBookId: { id: "group-1", accountBookId: "book-1" },
      },
      data: expect.objectContaining({
        name: "Cash",
        isCashAccount: true,
      }),
    });
    expect(tx.accountGroup.updateMany).toHaveBeenCalledWith({
      where: {
        accountBookId: "book-1",
        id: { in: ["group-1"] },
      },
      data: { isCashAccount: true },
    });
    expect(tx.account.updateMany).toHaveBeenCalledWith({
      where: {
        accountBookId: "book-1",
        groupId: { in: ["group-1"] },
      },
      data: { isCashAccount: true },
    });
  });

  it("preserves and returns group cash status when updating groups without a cash flag", async () => {
    tx.accountGroup.findUniqueOrThrow.mockResolvedValueOnce({
      type: AccountType.BALANCE,
      equityAccountSubtype: null,
      isCashAccount: true,
    });
    tx.accountGroup.update.mockImplementationOnce(async ({ data }) => ({
      id: "group-1",
      accountBookId: "book-1",
      type: AccountType.BALANCE,
      equityAccountSubtype: null,
      isActive: true,
      parentGroupId: null,
      sortOrder: null,
      ...data,
    }));

    const result = await updateAccountGroup({
      data: {
        id: "group-1",
        accountBookId: "book-1",
        name: "Cash renamed",
        type: AccountType.BALANCE,
      },
    });

    expect(tx.accountGroup.update).toHaveBeenCalledWith({
      where: {
        id_accountBookId: { id: "group-1", accountBookId: "book-1" },
      },
      data: expect.objectContaining({
        name: "Cash renamed",
        isCashAccount: true,
      }),
    });
    expect(tx.accountGroup.updateMany).toHaveBeenCalledWith({
      where: {
        accountBookId: "book-1",
        id: { in: ["group-1"] },
      },
      data: { isCashAccount: true },
    });
    expect(result).toEqual(
      expect.objectContaining({
        name: "Cash renamed",
        isCashAccount: true,
      }),
    );
  });

  it("cascades non-cash status when unmarking groups", async () => {
    await updateAccountGroup({
      data: {
        id: "group-1",
        accountBookId: "book-1",
        name: "Assets",
        type: AccountType.BALANCE,
        isCashAccount: false,
      },
    });

    expect(tx.accountGroup.updateMany).toHaveBeenCalledWith({
      where: {
        accountBookId: "book-1",
        id: { in: ["group-1"] },
      },
      data: { isCashAccount: false },
    });
    expect(tx.account.updateMany).toHaveBeenCalledWith({
      where: {
        accountBookId: "book-1",
        groupId: { in: ["group-1"] },
      },
      data: { isCashAccount: false },
    });
  });

  it("rejects marking a group cash when its subtree has non-cashable accounts", async () => {
    tx.account.findMany.mockResolvedValueOnce([
      { type: AccountType.BALANCE, unit: Unit.SECURITY },
    ]);

    await expect(
      updateAccountGroup({
        data: {
          id: "group-1",
          accountBookId: "book-1",
          name: "Cash",
          type: AccountType.BALANCE,
          isCashAccount: true,
        },
      }),
    ).rejects.toEqual({ code: "accountConstraint", issue: "cashSubtree" });

    expect(tx.accountGroup.update).not.toHaveBeenCalled();
    expect(tx.accountGroup.updateMany).not.toHaveBeenCalled();
  });
});
