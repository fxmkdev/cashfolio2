import type { ReturnFeatureFlags } from "@/shared/accounts/return-feature-flags";

export function readReturnFeatureFlags(
  env: Readonly<Record<string, string | undefined>> = process.env,
): ReturnFeatureFlags {
  return {
    accountsListReturnEnabled: env.ACCOUNTS_LIST_RETURN_ENABLED === "true",
    accountDetailReturnEnabled: env.ACCOUNT_DETAIL_RETURN_ENABLED === "true",
  };
}
