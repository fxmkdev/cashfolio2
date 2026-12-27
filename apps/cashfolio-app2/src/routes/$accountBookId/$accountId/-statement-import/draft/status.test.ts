import { describe, expect, test } from "vitest";
import { EquityAccountSubtype, Unit } from "@/.prisma-client/enums";
import { createAppI18n } from "@/i18n";
import { getStatementImportDraftStatus } from "./status";
import { createStatementImportDraft } from "../index";
import {
  accountOptions,
  createRow,
  currentAccount,
  getImportDraftStatus,
} from "../test-fixtures";
import {
  updateStatementImportDraftCounterAccount,
  updateStatementImportDraftTransaction,
} from "../index";

describe("statement import draft status", () => {
  test("rejects a complete currency that mismatches the selected account", () => {
    const draft = createStatementImportDraft({
      row: createRow(),
      sourceRowNumber: 2,
      currentAccount,
    });
    const counter = draft.transaction.bookings[1];
    counter.accountId = "asset-usd";
    expect(getImportDraftStatus(draft).message).toBe(
      "Booking 2: The account and booking must use the same unit.",
    );
    counter.currency = "USD";
    expect(getImportDraftStatus(draft).kind).toBe("ready");
  });

  test("requires a valid booking count and Gain/Loss pair before marking a row ready", () => {
    const draft = createStatementImportDraft({
      row: createRow(),
      sourceRowNumber: 2,
      currentAccount,
    });
    const accounts = accountOptions.map((a) =>
      a.value === "income-1"
        ? { ...a, equityAccountSubtype: EquityAccountSubtype.GAIN_LOSS }
        : a,
    );
    const t = createAppI18n("en").getFixedT("en", "statement");
    const status = () =>
      getStatementImportDraftStatus({
        draft,
        accounts,
        t,
        locale: "en-US",
        accountBookStartDate: new Date("2026-01-01"),
      });
    const [asset, counter] = draft.transaction.bookings;
    draft.transaction.bookings = [asset];
    expect(status().message).toBe(t("transactions:minimum"));
    draft.transaction.bookings = Array(101).fill(asset);
    expect(status().message).toBe(
      t("transactions:bookingLimit", { max: "100" }),
    );
    draft.transaction.bookings = [asset, { ...counter, accountId: "income-1" }];
    expect(status().kind).toBe("ready");
    draft.transaction.bookings.push(asset);
    expect(status().message).toBe(t("mutation:gainLossPair"));
  });

  test("reports missing security metadata before a zero amount", () => {
    const draft = createStatementImportDraft({
      row: createRow(),
      sourceRowNumber: 2,
      currentAccount,
    });
    draft.transaction.bookings[1] = {
      ...draft.transaction.bookings[1],
      accountId: "asset-usd",
      unit: Unit.SECURITY,
      symbol: "AAPL",
      value: "0",
    };
    expect(getImportDraftStatus(draft)).toMatchObject({
      kind: "error",
      message: "Booking 2: symbol and trade currency are required.",
    });
  });

  const large = "1" + "0".repeat(30);
  const tiny = "0.000000000001";
  test.each([
    { values: [large, tiny, `-${large}`], kind: "error" },
    { values: [large, `-${large}`, tiny], kind: "error" },
    { values: [large, tiny, `-${large}`, `-${tiny}`], kind: "ready" },
    { values: ["1", "-0.9999"], kind: "error" },
  ])("checks the exact balance for $values", ({ values, kind }) => {
    const draft = createStatementImportDraft({
      row: createRow(),
      sourceRowNumber: 2,
      currentAccount,
    });
    const first = draft.transaction.bookings[0];
    draft.transaction.bookings = values.map((value) => ({ ...first, value }));
    expect(getImportDraftStatus(draft).kind).toBe(kind);
  });

  test("maps negative statement amounts to credit current-account bookings", () => {
    const draft = createStatementImportDraft({
      row: createRow({ amount: "-45.10", "original amount": "42.00" }),
      sourceRowNumber: 2,
      currentAccount,
    });

    expect(draft.transaction.bookings).toMatchObject([
      { accountId: "asset-1", value: "-45.1" },
      { accountId: "", currency: "EUR", value: "42" },
    ]);
  });

  test("marks drafts as needing a counter account before import", () => {
    const draft = createStatementImportDraft({
      row: createRow(),
      sourceRowNumber: 2,
      currentAccount,
    });

    expect(getImportDraftStatus(draft)).toMatchObject({
      kind: "needs-edit",
      message: "Counter account is required.",
    });
  });

  test("marks ignored drafts as ignored before validating edits", () => {
    const draft = createStatementImportDraft({
      row: createRow(),
      sourceRowNumber: 2,
      currentAccount,
    });

    expect(getImportDraftStatus({ ...draft, ignored: true })).toMatchObject({
      kind: "ignored",
      label: "Ignored",
      message: "This row will not be imported.",
    });
  });

  test("validates same-currency drafts before import", () => {
    const draft = createStatementImportDraft({
      row: createRow({
        amount: "100.00",
        "original amount": "90.00",
        "original currency": "CHF",
      }),
      sourceRowNumber: 2,
      currentAccount,
    });
    draft.transaction.bookings[1] = {
      ...draft.transaction.bookings[1],
      accountId: "income-1",
    };

    expect(getImportDraftStatus(draft)).toMatchObject({
      kind: "error",
      message: "The sum of all bookings must be zero.",
    });

    draft.transaction.bookings[1] = {
      ...draft.transaction.bookings[1],
      value: "-100",
    };
    expect(getImportDraftStatus(draft).kind).toBe("ready");
  });

  test("requires the same exact decimal balance as the split editor and server", () => {
    const draft = createStatementImportDraft({
      row: createRow({
        amount: "0.30",
        "original amount": "0.10",
        "original currency": "CHF",
      }),
      sourceRowNumber: 2,
      currentAccount,
    });
    const bookings = draft.transaction.bookings;
    bookings[1].accountId = "income-1";
    bookings.push({ ...bookings[1], value: "-0.2" });
    expect(getImportDraftStatus(draft).kind).toBe("ready");

    bookings[2].value = "-0.2001";
    expect(getImportDraftStatus(draft)).toMatchObject({
      kind: "error",
      message: "The sum of all bookings must be zero.",
    });
  });

  test("marks drafts before the account book start date as invalid", () => {
    const draft = createStatementImportDraft({
      row: createRow({ date: "2025-12-31" }),
      sourceRowNumber: 2,
      currentAccount,
    });
    const updated = updateStatementImportDraftCounterAccount({
      draft,
      selectedAccount: accountOptions.find(
        (account) => account.value === "income-1",
      ),
    });

    expect(getImportDraftStatus(updated)).toMatchObject({
      kind: "error",
      message:
        "Booking 1: Date cannot be before account book start date (1/1/2026).",
    });
  });

  test("drafts are not ready when edits remove the current ledger account booking", () => {
    const draft = createStatementImportDraft({
      row: createRow(),
      sourceRowNumber: 2,
      currentAccount,
    });
    const withCounterAccount = updateStatementImportDraftCounterAccount({
      draft,
      selectedAccount: accountOptions.find(
        (account) => account.value === "income-1",
      ),
    });
    const withoutCurrentAccount = updateStatementImportDraftTransaction({
      draft: withCounterAccount,
      transaction: {
        ...withCounterAccount.transaction,
        bookings: withCounterAccount.transaction.bookings.filter(
          (booking) => booking.accountId !== "asset-1",
        ),
      },
    });

    expect(getImportDraftStatus(withoutCurrentAccount)).toMatchObject({
      kind: "error",
      message: "Imported transaction must include the current ledger account.",
    });
  });
});
