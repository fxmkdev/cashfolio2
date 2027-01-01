import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  harness,
  renderHook,
} from "@/components/hierarchy-organize/organizer-test-hook-harness";
import { deferred } from "@/server/test-support/deferred";
import { getTransaction, rebookBooking } from "@/server/transactions";
import { filterLedgerAccounts } from "./account-switcher-data";
import { useLedgerColumnDefs } from "./page-columns";
import { useLedgerPageController } from "./page-controller";
import { loadLedgerPageData } from "./page-loader";
import type { LedgerPageLoaderData } from "./page-view.types";
import { bookNames } from "@/shared/accounts/book-names";
import { assetAccount as account, rows } from "./page-view.story-fixtures";
import type { LoadedTransaction } from "./transaction-workflow";

vi.mock("react", async () => {
  const { reactHooksMock } =
    await import("@/components/hierarchy-organize/organizer-test-hook-harness");
  return {
    ...reactHooksMock,
    useMemo: (create: () => unknown) => create(),
    useReducer(
      reduce: (state: unknown, event: unknown) => unknown,
      initial: unknown,
    ) {
      const index = harness.cursor++;
      harness.slots[index] ??= initial;
      return [
        harness.slots[index],
        (event: unknown) => {
          harness.slots[index] = reduce(harness.slots[index], event);
        },
      ];
    },
  };
});
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@mantine/notifications", () => ({ notifications: { show: vi.fn() } }));
vi.mock("@/book-names-context", () => ({
  useBookNames: () =>
    bookNames({ languages: ["en"], accounts: [], groups: [] }, "en"),
  useRefreshBookNames: () => vi.fn(),
}));
vi.mock("@/classification-context", () => ({
  useRefreshAssetClasses: () => vi.fn(),
}));
vi.mock("@/components/account-editor/edit-account-modal", () => ({
  createAccountInitialValues: (row: unknown) => row,
}));
vi.mock("@/server/accounts", () => ({
  updateAccount: vi.fn(),
  archiveAccount: vi.fn(),
  unarchiveAccount: vi.fn(),
  deleteAccount: vi.fn(),
}));
vi.mock("@/server/transactions", () => ({
  createSimpleTransaction: vi.fn(),
  createTransaction: vi.fn(),
  deleteTransaction: vi.fn(),
  getTransaction: vi.fn(),
  rebookBooking: vi.fn(),
  updateTransaction: vi.fn(),
}));
vi.mock("./page-loader", () => ({ loadLedgerPageData: vi.fn() }));
vi.mock("../-statement-import", () => ({
  getStatementImportDisabledReason: () => null,
}));
vi.mock("./page-columns", () => ({ useLedgerColumnDefs: vi.fn(() => []) }));

beforeEach(() => {
  harness.slots = [];
  harness.cleanups = [];
  vi.clearAllMocks();
});
afterEach(() => harness.cleanups.forEach((cleanup) => cleanup()));

function createLoaderData(accounts: (typeof account)[]): LedgerPageLoaderData {
  return {
    account,
    accounts: accounts.map((item) => ({
      ...item,
      accountBookId: "book",
      groupId: null,
      group: null,
      groupPath: "",
      groupPathSegments: [],
      groupPathOrder: [],
      statementImportCsvFormat: null,
      nameTranslations: {},
      sortOrder: null,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-01"),
    })),
    accountGroups: [],
    existingNodes: [],
    rows,
    accountTreeRow: {
      ...account,
      nodeType: "account",
      groupId: "group",
      parentId: "group",
      sortOrder: null,
      balance: 0,
      balanceInReferenceCurrency: null,
      openingBalance: 0,
      deletable: true,
      deleteDisabledReason: undefined,
      archivable: true,
      archiveDisabledReason: undefined,
      unarchivable: false,
      unarchiveDisabledReason: undefined,
    },
    navigationGroups: [],
    showGainLoss: false,
    periodBounds: {
      minBookingDate: "2026-01-01",
      maxDate: "2026-01-31",
      currentDate: "2026-01-31",
      openingBalancesBookingDate: "2025-12-31",
    },
    referenceCurrency: "CHF",
    firstBookingDate: null,
    balanceBeforePeriod: 0,
    hasBookingsBeforePeriod: false,
  };
}

function renderPage(loaderData: LedgerPageLoaderData) {
  return renderHook(() =>
    useLedgerPageController({
      loaderData,
      accountBookId: "book",
      hasPeriodFilter: false,
      setPeriodFilter: vi.fn(),
      pendingScrollRef: { current: undefined },
      invalidate: vi.fn(),
      onAccountDeleted: vi.fn(),
      onSelectAccount: vi.fn(),
      onOpenImportPage: vi.fn(),
    }),
  );
}

function render(accounts: (typeof account)[] = []) {
  return renderPage(createLoaderData(accounts));
}

it("updates category destinations when a constraint refresh reports an archive", async () => {
  const data = createLoaderData([account, { ...account, id: "other" }]);
  const expense = {
    type: "EQUITY",
    equityAccountSubtype: "EXPENSE",
    unit: null,
    currency: null,
  } as const;
  data.account = { ...data.account, ...expense };
  data.accounts = data.accounts.map((item) => ({ ...item, ...expense }));
  const page = renderPage(data);
  expect(page.accountSwitcher?.tree.accountIds).toEqual(
    new Set([account.id, "other"]),
  );
  vi.mocked(loadLedgerPageData).mockResolvedValueOnce({
    ...data,
    accounts: data.accounts.map((item) => ({
      ...item,
      isActive: item.id !== "other",
    })),
  });
  await page.onRefreshConstraints!();
  const tree = renderPage(data).accountSwitcher!.tree;
  expect(tree.archivedAccountIds).toEqual(new Set(["other"]));
  expect(filterLedgerAccounts(tree, "", false).data[0]?.children).toEqual([
    expect.objectContaining({ value: account.id }),
  ]);
  expect(filterLedgerAccounts(tree, "", true).data[0]?.children).toHaveLength(
    2,
  );
});

it.each([
  ["onEditClick", "edit account"],
  ["onCopyClick", "archive account"],
  ["onEditClick", "delete account"],
  ["onCopyClick", "bulk delete"],
  ["onEditClick", "bulk rebook"],
] as const)("cancels a delayed %s when opening %s", async (start, action) => {
  const pending = deferred<LoadedTransaction>();
  vi.mocked(getTransaction).mockReturnValueOnce(pending.promise);
  render();
  const columns = vi.mocked(useLedgerColumnDefs).mock.lastCall![0];
  // The grid treats handlers as void, but the controller returns the load promise.
  const loading = columns[start]("tx");
  expect(loading).toBeInstanceOf(Promise);
  expect(getTransaction).toHaveBeenCalledOnce();
  const page = render();
  const actions = {
    "edit account": page.onOpenAccountEdit,
    "archive account": page.onOpenArchiveAccount,
    "delete account": page.onOpenDeleteAccount,
    "bulk delete": page.bulkActions!.onDelete,
    "bulk rebook": page.bulkActions!.onRebook!,
  };
  actions[action]();
  pending.resolve({
    id: "tx",
    version: "a".repeat(64),
    description: "Delayed",
    bookings: [],
  });
  await loading;
  const current = render();
  expect(current).toMatchObject({
    editModalOpened: false,
    simpleModalOpened: false,
    splitModalOpened: false,
  });
  const openDialogs = {
    "edit account": current.accountEditModalOpened,
    "archive account": !!current.archivingAccount,
    "delete account": !!current.deletingAccount,
    "bulk delete":
      current.bulkActions?.dialogOpened &&
      current.bulkActions.dialog?.action === "delete",
    "bulk rebook":
      current.bulkActions?.dialogOpened &&
      current.bulkActions.dialog?.action === "rebook",
    rebook: current.rebookModalOpened,
    delete: !!current.deletingTransaction,
  };
  expect(Object.entries(openDialogs).filter(([, opened]) => opened)).toEqual([
    [action, true],
  ]);
});

it("keeps archived targets out of creation and forwards the explicit rebook selection", async () => {
  const archived = { ...account, id: "old", isActive: false };
  const accounts = [
    account,
    archived,
    { ...archived, id: "other", currency: "EUR" },
  ];
  const page = render(accounts);
  expect(page.accountOptions.map((option) => option.value)).toEqual([
    account.id,
  ]);
  expect(page.simpleCounterAccountOptions).toEqual([]);
  vi.mocked(useLedgerColumnDefs).mock.lastCall![0].onRebookClick({
    bookingId: "booking",
    transactionId: "tx",
    bookingValue: 10,
    bookingUnit: account,
  });
  const rebook = render(accounts);
  expect(rebook.rebookTargetAccountOptions).toMatchObject([
    { value: "old", archived: "account" },
  ]);
  await rebook.onSubmitRebookBooking({
    targetAccountId: "old",
    allowArchivedTarget: true,
  });
  expect(rebookBooking).toHaveBeenCalledWith({
    data: {
      accountBookId: "book",
      bookingId: "booking",
      targetAccountId: "old",
      allowArchivedTarget: true,
    },
  });
});
