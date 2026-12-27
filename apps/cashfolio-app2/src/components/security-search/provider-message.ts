import type { TFunction } from "i18next";
import type { ProviderFailure } from "@/shared/securities/failures";

export function providerMessage(reason: ProviderFailure, t: TFunction<string>) {
  switch (reason) {
    case "configuration":
      return t("securities:configuration");
    case "credentials":
      return t("securities:credentials");
    case "subscription":
      return t("securities:subscription");
    case "quota":
      return t("securities:quota");
    case "malformed":
      return t("securities:malformed");
  }
}
