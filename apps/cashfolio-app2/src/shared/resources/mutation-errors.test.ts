import { ResourceLimitError } from "./resource-error";
import { describe, expect, it } from "vitest";
import { ACCOUNT_BOOK_BUSY_MESSAGE, getMutationError } from "./mutation-errors";

describe("mutation error feedback", () => {
  it("uses the wire code independently of the language and rejects conflicting codes", () => {
    expect(
      getMutationError({ code: "account_book_busy", message: "Gesperrt" })
        .isBusy,
    ).toBe(true);
    expect(
      getMutationError(
        Object.assign(new Error(ACCOUNT_BOOK_BUSY_MESSAGE), { code: "other" }),
      ).isBusy,
    ).toBe(false);
    expect(
      getMutationError(new Error("Dieses Kontenbuch wird gerade bearbeitet."))
        .isBusy,
    ).toBe(false);
    const resource = new ResourceLimitError(
      ACCOUNT_BOOK_BUSY_MESSAGE,
      429,
      15,
      "provider_request_limit",
    );
    expect(getMutationError(resource)).toMatchObject({
      resourceCode: "provider_request_limit",
      isBusy: false,
    });
    expect(resource.retryAfter).toBe(15);
  });
  it.each([
    {
      code: "transactionValidation",
      issues: [
        {
          reason: "earlyDate",
          date: "2026-01-04",
          booking: 2,
          message: "private",
        },
      ],
    },
    {
      code: "statementImportFormat",
      issue: { code: "headerDisabled", header: "Amount", message: "private" },
    },
    {
      code: "assetClassNameConflict",
      language: "es",
      name: "Clase",
      message: "private",
    },
  ])("drops extra diagnostics from recognized payloads %j", (error) => {
    const result = getMutationError(error);
    expect(JSON.stringify(result)).not.toContain("private");
    expect(result).not.toEqual({ isBusy: false, isUncertainOutcome: false });
  });
  it("only offers safe retry for a confirmed busy-book rollback", () => {
    expect(getMutationError(new Error(ACCOUNT_BOOK_BUSY_MESSAGE))).toEqual({
      isBusy: true,
      isUncertainOutcome: false,
    });
    expect(getMutationError(new Error("Account is archived"))).toEqual({
      isBusy: false,
      isUncertainOutcome: false,
    });
    expect(getMutationError(null)).not.toHaveProperty("message");
  });
  it.each([
    { code: "bookStartAfterBooking", date: "2026-01-01T00:00:00Z" },
    { code: "statementRejected", reason: "earlyDate", date: "2026-02-30" },
    Object.assign(new Error("Network error"), { code: "unknown" }),
    Object.assign(new Error("Account type cannot be changed"), {
      code: "unknown",
    }),
  ])("drops malformed or conflicting constraints %j", (error) => {
    expect(getMutationError(error)).toEqual({
      isBusy: false,
      isUncertainOutcome: false,
    });
  });
  it.each([
    new TypeError("Failed to fetch"),
    new TypeError(ACCOUNT_BOOK_BUSY_MESSAGE),
    Object.assign(new TypeError("Failed to fetch"), {
      code: "account_book_busy",
    }),
    new Error("Network error"),
    new DOMException("Aborted", "AbortError"),
  ])("explains uncertainty after network failure: %s", (error) => {
    expect(getMutationError(error)).toMatchObject({
      isBusy: false,
      isUncertainOutcome: true,
    });
    expect(getMutationError(error)).not.toHaveProperty("message");
  });
});
