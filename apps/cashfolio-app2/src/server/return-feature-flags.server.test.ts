import { describe, expect, it } from "vitest";
import { readReturnFeatureFlags } from "./return-feature-flags.server";

describe("Return runtime feature flags", () => {
  it.each([undefined, "", "false", "TRUE", "1", " true ", "invalid"])(
    "disables both features for %s",
    (value) => {
      expect(
        readReturnFeatureFlags({
          ACCOUNTS_LIST_RETURN_ENABLED: value,
          ACCOUNT_DETAIL_RETURN_ENABLED: value,
        }),
      ).toEqual({
        accountsListReturnEnabled: false,
        accountDetailReturnEnabled: false,
      });
    },
  );

  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])("resolves list=%s and detail=%s independently", (list, detail) => {
    expect(
      readReturnFeatureFlags({
        ACCOUNTS_LIST_RETURN_ENABLED: String(list),
        ACCOUNT_DETAIL_RETURN_ENABLED: String(detail),
      }),
    ).toEqual({
      accountsListReturnEnabled: list,
      accountDetailReturnEnabled: detail,
    });
  });
});
