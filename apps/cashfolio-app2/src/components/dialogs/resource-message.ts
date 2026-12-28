import type { TFunction } from "i18next";
import type { ResourceErrorCode } from "@/shared/resources/resource-error";

export function resourceMessage(
  code: ResourceErrorCode | undefined,
  t: TFunction<"mutation">,
) {
  switch (code) {
    case "provider_request_limit":
      return t("mutation:limit");
    case "read_deadline":
      return t("mutation:deadline");
    case "history_revision_changed":
      return t("mutation:revision");
    default:
      return undefined;
  }
}
