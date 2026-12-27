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
  it("only offers safe retry for a confirmed busy-book rollback", () => {
    expect(getMutationError(new Error(ACCOUNT_BOOK_BUSY_MESSAGE))).toEqual({
      isBusy: true,
      isUncertainOutcome: false,
    });
    expect(getMutationError(new Error("Account is archived"))).toEqual({
      message: "Account is archived",
      isBusy: false,
      isUncertainOutcome: false,
    });
    expect(getMutationError(null).message).toBeUndefined();
  });
  it.each([
    new TypeError("Failed to fetch"),
    new TypeError(ACCOUNT_BOOK_BUSY_MESSAGE),
    new Error("Network error"),
    new DOMException("Aborted", "AbortError"),
  ])("explains uncertainty after network failure: %s", (error) => {
    expect(getMutationError(error)).toMatchObject({
      isBusy: false,
      isUncertainOutcome: true,
    });
    expect(getMutationError(error).message).toBeUndefined();
  });
});
