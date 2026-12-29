import { validateStatementImportCsvFormatFormValue } from "@/components/account-editor/values";
import { csvFormatMessage } from "./csv-format-message";
import { contextualAccountIssue } from "@/shared/accounts/account-presentation";
import {
  transactionError,
  transactionReasons,
} from "@/shared/transactions/transaction-errors";
import {
  accountIssues,
  accountIssueFor,
} from "@/shared/accounts/account-issues";
import { GAIN_LOSS_SIMPLE_TRANSACTION_INVARIANT_MESSAGE } from "@/shared/transactions/gain-loss-transaction-invariant";
import { describe, expect, it } from "vitest";
import { createAppI18n } from "@/i18n";
import { getMutationError } from "@/shared/resources/mutation-errors";
import { ResourceLimitError } from "@/shared/resources/resource-error";
import { mutationMessage } from "./mutation-message";
import { simpleTransactionError } from "../transactions/transaction-issue-message";

describe("localized mutation messages", () => {
  const t = createAppI18n("de").getFixedT(null, "mutation");
  it.each([
    ["archivedParent", "archivierten Kategoriegruppe"],
    ["incompatible", "Kategoriegruppe passt nicht"],
    ["descendant", "Untergruppen"],
    ["self", "Kategoriegruppe"],
    ["typeLocked", "Kategorieart"],
    ["groupLocked", "Art der Kategoriegruppe"],
    ["duplicateAccount", "Kategorie mit diesem Namen"],
  ] as const)(
    "preserves %s when the category editor formats a server error",
    (issue, expected) => {
      const failure = getMutationError({ code: "accountConstraint", issue });
      failure.accountIssue = contextualAccountIssue(
        failure.accountIssue!,
        "categories",
      );
      expect(mutationMessage(failure, t, "en-US")).toContain(expected);
      expect(contextualAccountIssue(failure.accountIssue!, "categories")).toBe(
        failure.accountIssue!,
      );
    },
  );

  it.each([
    [{ amount: { mode: "signed", column: 1 } }, "mappings.date"],
    [{ date: 0, amount: { mode: "signed" } }, "mappings.amount.column"],
  ] as const)(
    "identifies the invalid CSV mapping in the editor and on save for %s",
    (mappings, field) => {
      const json = JSON.stringify({
        hasHeader: true,
        delimitersToGuess: [","],
        mappings,
      });
      const issue = validateStatementImportCsvFormatFormValue(json, "BALANCE");
      expect(issue).toEqual({ code: "reference", path: field });
      for (const lang of ["en", "de", "es"] as const) {
        const translate = createAppI18n(lang).getFixedT(null, "mutation");
        const local = csvFormatMessage(issue!, translate);
        expect(local).toContain(field);
        expect(
          mutationMessage(
            getMutationError({ code: "statementImportFormat", issue }),
            translate,
            "en-US",
          ),
        ).toBe(local);
      }
    },
  );
  it("translates recognized account issue codes and rejects unknown values", () => {
    const en = createAppI18n("en").getFixedT(null, "mutation");
    for (const [issue, message] of Object.entries(accountIssues)) {
      expect(accountIssueFor(message)).toBe(issue);
      const error = getMutationError({ code: "accountConstraint", issue });
      const translated = mutationMessage(error, t, "en-US");
      expect(translated).not.toBe(t("failed"));
      expect(translated).not.toBe(mutationMessage(error, en, "en-US"));
    }
    for (const issue of ["constructor", "unknown", null]) {
      expect(
        mutationMessage(
          getMutationError({ code: "accountConstraint", issue }),
          t,
          "en-US",
        ),
      ).toBe(t("failed"));
    }
    expect(
      mutationMessage(
        getMutationError({ code: "bookStartAfterBooking", date: "2026-03-29" }),
        t,
        "de-DE",
      ),
    ).toContain("29.3.2026");
    expect(
      mutationMessage(
        getMutationError({ code: "bookStartAfterBooking", date: "bad" }),
        t,
        "de-DE",
      ),
    ).toBe(t("failed"));
  });
  it.each([
    ["en", "The number of Viewers has changed", "before confirming again"],
    ["de", "Personen mit Lesezugriff", "vor der erneuten Bestätigung"],
  ] as const)(
    "explains a stale deletion warning in %s",
    (language, reason, guidance) => {
      const error = getMutationError({
        code: "account_book_membership_changed",
      });
      const translate = createAppI18n(language).getFixedT(null, "mutation");
      const message = mutationMessage(error, translate, "en-US");
      expect(message).toContain(reason);
      expect(message).toContain(guidance);
    },
  );
  it.each([
    "descriptionLimit",
    "invalidDate",
    "currencyRequired",
    "cryptoRequired",
    "securityRequired",
    "minimum",
    "sum",
    "unitMismatch",
    "incomeDebit",
    "expenseCredit",
    "gainLossPair",
    "opening",
    "earlyDate",
  ])("translates statement rejection %s", (reason) => {
    const error = getMutationError({
      code: "statementRejected",
      reason,
      date: "2026-01-04",
    });
    const german = mutationMessage(error, t, "en-CH");
    expect(german).not.toBe(t("failed"));
    expect(german).not.toBe(
      mutationMessage(
        error,
        createAppI18n("en").getFixedT(null, "mutation"),
        "en-CH",
      ),
    );
  });
  it("keeps the unit code limit in the statement alert without a booking number", () => {
    const error = getMutationError({
      code: "statementRejected",
      reason: "unitLimit",
    });
    expect(mutationMessage(error, t, "en-CH")).toBe(
      "Ein Einheitenkürzel darf höchstens 64 Zeichen enthalten.",
    );
    const english = createAppI18n("en").getFixedT(null, "mutation");
    expect(mutationMessage(error, english, "en-US")).toBe(
      "A unit code cannot exceed 64 characters.",
    );
  });
  it.each([
    { code: "headerDisabled" },
    { code: "reference", path: 42 },
    { code: "reference", path: "mappings.private-value" },
    { code: "unknown" },
  ])("ignores malformed CSV issues %j", (issue) => {
    expect(
      mutationMessage(
        getMutationError({ code: "statementImportFormat", issue }),
        t,
        "en-CH",
      ),
    ).toBe(t("failed"));
  });
  it.each([
    "formatObject",
    "headerFlag",
    "delimiters",
    "json",
    "columns",
    "dateFormat",
    "numberFormat",
    "decimal",
    "thousands",
    "mappings",
    "amountMapping",
    "amountMode",
    "descriptionMapping",
    "mappingRequired",
    "index",
    "sides",
    "separators",
    "accountsOnly",
    "reference",
  ])("explains CSV setting %s in both languages", (code) => {
    const error = getMutationError({
      code: "statementImportFormat",
      issue: { code, path: "mappings.amount.column" },
    });
    const english = mutationMessage(
      error,
      createAppI18n("en").getFixedT(null, "mutation"),
      "en-CH",
    );
    const german = mutationMessage(error, t, "en-CH");
    expect(german).not.toBe(t("failed"));
    expect(german).not.toBe(english);
    if (code === "reference")
      expect(german).toContain("mappings.amount.column");
  });
  it("keeps CSV references and regional limits intact", () => {
    expect(
      mutationMessage(
        getMutationError({
          code: "statementImportFormat",
          issue: { code: "headerDisabled", header: "Booked" },
        }),
        t,
        "en-CH",
      ),
    ).toBe(
      "Die Spaltenüberschrift „Booked“ kann nur verwendet werden, wenn hasHeader auf true gesetzt ist.",
    );
    expect(
      mutationMessage(
        getMutationError({ code: "importLimit", limit: "description" }),
        t,
        "en-US",
      ),
    ).toBe("Beschreibungen dürfen höchstens 4,000 Zeichen enthalten.");
  });
  it.each([
    "assetClassNameRequired",
    "assetClassNameTooLong",
    "assetClassMissing",
    "assetClassParentMissing",
    "assetClassNoDefault",
    "assetClassCycle",
    "assetClassHasChildren",
    "assetClassReplacement",
    "assetClassStale",
    "assetClassDeleteStale",
  ])("translates %s without server text", (code) => {
    const failure = getMutationError({ code });
    const english = mutationMessage(
      failure,
      createAppI18n("en").getFixedT(null, "mutation"),
      "en-US",
    );
    const german = mutationMessage(failure, t, "en-US");
    expect(german).not.toBe(t("failed"));
    expect(german).not.toBe(english);
  });
  it("explains a cross-language conflict in the viewer's language and rejects malformed parameters", () => {
    const conflict = {
      code: "assetClassNameConflict",
      defaultId: "EQUITIES",
      name: "Aktien",
      language: "de",
    };
    const spanish = getMutationError({
      ...conflict,
      language: "es",
      name: "Renta variable",
    });
    expect(
      mutationMessage(
        spanish,
        createAppI18n("en").getFixedT(null, "mutation"),
        "en-US",
      ),
    ).toContain("“Equities” appears as “Renta variable” in Spanish");
    const error = getMutationError(structuredClone(conflict));
    expect(
      mutationMessage(
        error,
        createAppI18n("en").getFixedT(null, "mutation"),
        "en-US",
      ),
    ).toContain("“Equities” appears as “Aktien” in German");
    expect(mutationMessage(error, t, "en-US")).toContain(
      "„Aktien“ ist auf dieser Ebene auf Deutsch bereits vergeben",
    );
    expect(
      mutationMessage(
        getMutationError({ ...conflict, language: "diagnostics" }),
        t,
        "en-US",
      ),
    ).toBe(t("failed"));
  });
  it.each([
    ["provider_request_limit", "Zu viele Anfragen"],
    ["read_deadline", "zu lange gedauert"],
    ["history_revision_changed", "Verlauf hat sich geändert"],
    ["unknown", "konnte nicht gespeichert werden"],
    ["cancelled", "prüfen Sie die gespeicherten Daten"],
  ] as const)(
    "uses resource code %s without leaking provider text",
    (code, expected) => {
      const failure = getMutationError(
        new ResourceLimitError("diagnostics", 503, 3, code),
      );
      expect(failure.isBusy).toBe(false);
      expect(mutationMessage(failure, t, "en-US")).toContain(expected);
    },
  );

  it("shows the latest book start date in the regional format independently of language", () => {
    const error = getMutationError(
      new Error(
        "Start date cannot be after first non-opening booking date (2026-03-29).",
      ),
    );
    expect(mutationMessage(error, t, "en-US")).toBe(
      "Das Startdatum darf nicht nach der ersten Buchung liegen, die keine Eröffnungsbuchung ist (3/29/2026).",
    );
    expect(
      mutationMessage(
        error,
        createAppI18n("en").getFixedT(null, "mutation"),
        "de-DE",
      ),
    ).toBe(
      "Start date cannot be after the first non-opening booking date (29.3.2026).",
    );
  });
  it.each(["2026-02-30", "2026-03-29). private diagnostics (2026-04-01"])(
    "rejects an invalid start date parameter %s",
    (date) => {
      const error = getMutationError(
        new Error(
          `Start date cannot be after first non-opening booking date (${date}).`,
        ),
      );
      expect(mutationMessage(error, t, "en-US")).toBe(t("failed"));
    },
  );
  const early = "Date cannot be before account book start date (2026-03-29).";
  it.each([
    early,
    `Booking 2: ${early}`,
    `Booking 0: ${early} Booking 1: ${early}`,
    `Booking 0: private diagnostics. Booking 1: ${early} Booking 2: private diagnostics.`,
  ])(
    "formats only the regional date from a booking rejection: %s",
    (message) => {
      const error = getMutationError(new Error(message));
      expect(
        mutationMessage(
          error,
          createAppI18n("en").getFixedT(null, "mutation"),
          "en-US",
        ),
      ).toBe("Date cannot be before account book start date (3/29/2026).");
      expect(mutationMessage(error, t, "en-US")).toBe(
        "Das Datum darf nicht vor dem Startdatum des Kontenbuchs (3/29/2026) liegen.",
      );
      expect(mutationMessage(error, t, "de-DE")).toContain("29.3.2026");
    },
  );

  it.each([
    [
      "Cannot unarchive account because its parent group is archived",
      "Das Konto",
    ],
    [
      "Cannot unarchive group because its parent group is archived",
      "Die Gruppe",
    ],
    ["Cannot delete group because it contains accounts", "Die Gruppe"],
    ["Cannot delete group because it contains sub-groups", "Die Gruppe"],
    ["Cannot archive group because it contains active accounts", "Die Gruppe"],
    [
      "Cannot archive group because it contains active sub-groups",
      "Die Gruppe",
    ],
    [
      "Cannot delete category group because it contains categories",
      "Die Kategoriegruppe",
    ],
    [
      "Cannot delete category group because it contains sub-category groups",
      "Die Kategoriegruppe",
    ],
    [
      "Cannot archive category group because it contains active categories",
      "Die Kategoriegruppe",
    ],
    [
      "Cannot archive category group because it contains active sub-category groups",
      "Die Kategoriegruppe",
    ],
    ["Cannot delete category because it has bookings", "Die Kategorie"],
    [
      "Cannot unarchive category because its parent category group is archived",
      "Die Kategorie",
    ],
    [
      "Cannot unarchive category group because its parent category group is archived",
      "Die Kategoriegruppe",
    ],
    ["This account is no longer available.", "Dieses Konto"],
    [
      GAIN_LOSS_SIMPLE_TRANSACTION_INVARIANT_MESSAGE,
      "genau eine Buchung in einer Gewinn-/Verlustkategorie und eine Kontobuchung",
    ],
    ["Move or delete child classes first", "untergeordneten Anlageklassen"],
    ["Cannot delete account because it has bookings", "Buchungen"],
    [
      "Cannot archive account because its current or scheduled balance is not 0",
      "Saldo",
    ],
    ["An account with this name already exists in this group", "Konto"],
    ["A group with this name already exists", "Gruppe"],
    [
      "A category with this name already exists in this category group",
      "Kategorie",
    ],
    ["A category group with this name already exists", "Kategoriegruppe"],
    [
      "The selected parent is no longer available. Refresh and choose another parent.",
      "Eintrag",
    ],
    [
      "The selected asset class is no longer available. Refresh and choose another class.",
      "Anlageklasse",
    ],
    ["This category is no longer available.", "Kategorie"],
    [
      "Opening balance transactions can only be managed from account settings.",
      "Eröffnungssaldo",
    ],
    ["The selected transaction changed. Refresh and try again.", "Transaktion"],
    [
      "Target account must use the same unit as the booking.",
      "Das Zielkonto muss dieselbe",
    ],
    ["Target account was not found.", "Das Zielkonto wurde nicht"],
    [
      "Target account must be different from the current account.",
      "Das Zielkonto muss sich",
    ],
    ["Source booking unit details are incomplete.", "Die Angaben zur Einheit"],
    ["Target account unit details are incomplete.", "Die Angaben zur Einheit"],
    [
      "Income categories cannot have debit entries.",
      "Einnahmenkategorien dürfen keine Sollbuchungen",
    ],
    [
      "Expense categories cannot have credit entries.",
      "Ausgabenkategorien dürfen keine Habenbuchungen",
    ],
    [
      "One or more selected bookings no longer exist in this account book. Refresh and try again.",
      "Mindestens eine ausgewählte Buchung",
    ],
    [
      "One or more selected transactions no longer exist in this account book. Refresh and try again.",
      "Mindestens eine ausgewählte Transaktion",
    ],
    ["Target account is no longer active.", "Zielkonto"],
  ])(
    "recognizes a legacy constraint without allowing retry: %s",
    (message, expected) => {
      const failure = getMutationError(new Error(message));
      expect(failure.isBusy).toBe(false);
      expect(mutationMessage(failure, t, "en-US")).toContain(expected);
      expect(
        mutationMessage(
          failure,
          createAppI18n("en").getFixedT(null, "mutation"),
          "en-US",
        ),
      ).toBe(message);
    },
  );
  it("explains how to reselect a target archived since the dialog opened", () => {
    const failure = getMutationError(
      new Error("Target account must be active."),
    );
    expect(failure.isBusy).toBe(false);
    expect(mutationMessage(failure, t, "en-US")).toContain(
      "Das Ziel wurde archiviert",
    );
    expect(
      mutationMessage(
        failure,
        createAppI18n("en").getFixedT(null, "mutation"),
        "en-US",
      ),
    ).toContain("Show Archived");
  });

  it("falls back safely when no message is available", () => {
    expect(mutationMessage(getMutationError(null), t, "en-US")).toBe(
      t("failed"),
    );
  });
});

describe("transaction error transport", () => {
  const de = createAppI18n("de").getFixedT(null, "mutation");
  const en = createAppI18n("en").getFixedT(null, "mutation");
  it.each(transactionReasons)("localizes %s", (reason) => {
    const error = getMutationError(
      structuredClone(
        transactionError(
          reason === "earlyDate" ? { reason, date: "2026-01-04" } : { reason },
        ),
      ),
    );
    const message = mutationMessage(error, de, "en-US");
    expect(message).not.toContain("transactions:");
    expect(message).not.toBe(de("failed"));
    expect(message).not.toBe(mutationMessage(error, en, "en-US"));
  });
  it("offers a possible recovery for each missing account", () => {
    const current = getMutationError(
      transactionError({ reason: "missingCurrentAccount" }),
    );
    const counter = getMutationError(
      transactionError({ reason: "missingAccount" }),
    );
    expect(mutationMessage(current, en, "en-US")).toContain(
      "start the transaction from another ledger",
    );
    expect(mutationMessage(counter, en, "en-US")).toContain(
      "Choose another account or category",
    );
    expect(mutationMessage(current, de, "de-DE")).toContain(
      "in einem anderen Konto",
    );
    expect(mutationMessage(counter, de, "de-DE")).toContain(
      "Wählen Sie ein anderes Konto oder eine andere Kategorie",
    );
  });

  it("shows a shared date once in simple entry and preserves split booking numbers", () => {
    const error = getMutationError(
      transactionError(
        { reason: "earlyDate", booking: 1, date: "2026-02-01" },
        { reason: "earlyDate", booking: 2, date: "2026-02-01" },
      ),
    );
    const message = "Date cannot be before account book start date (2/1/2026).";
    expect(mutationMessage(simpleTransactionError(error)!, en, "en-US")).toBe(
      message,
    );
    expect(mutationMessage(error, en, "en-US")).toBe(
      `Booking 1: ${message} Booking 2: ${message}`,
    );
  });

  it("keeps distinct dates and unrelated booking issues in simple entry", () => {
    const error = getMutationError(
      transactionError(
        { reason: "earlyDate", date: "2026-01-04", booking: 1 },
        { reason: "accountMismatch", booking: 2 },
        { reason: "earlyDate", date: "2026-02-01", booking: 2 },
      ),
    );
    expect(simpleTransactionError(error)?.transactionIssues).toEqual([
      { reason: "earlyDate", date: "2026-01-04" },
      { reason: "accountMismatch", booking: 2 },
      { reason: "earlyDate", date: "2026-02-01" },
    ]);
  });

  it("keeps the accounting day in the regional format and identifies the booking", () => {
    const error = getMutationError(
      transactionError(
        { reason: "earlyDate", booking: 2, date: "2026-01-04" },
        { reason: "nonzero", booking: 3 },
      ),
    );
    expect(mutationMessage(error, de, "en-US")).toBe(
      "Buchung 2: Das Datum darf nicht vor dem Startdatum des Kontenbuchs (1/4/2026) liegen. Buchung 3: Der Betrag darf nicht null sein",
    );
  });
  it.each([
    { reason: "earlyDate", date: "2026-02-30" },
    { reason: "nonzero", booking: 0 },
    { reason: "diagnostic" },
    null,
  ])("rejects malformed details %j", (issue) => {
    const error = getMutationError({
      code: "transactionValidation",
      issues: [issue],
    });
    expect(mutationMessage(error, de, "en-US")).toBe(de("failed"));
  });
});
