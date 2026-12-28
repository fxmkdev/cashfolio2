import { displayName, type Named } from "@/shared/name-translations";
import type { ClassificationNode } from "@/shared/classification/asset-class";
import {
  assetClassDisplayNames,
  translatedDefaults,
} from "@/shared/classification/asset-class-names";
import type { TFunction } from "i18next";
import type { OrganizeLifecycleAction } from "@/shared/hierarchy-organize/types";

export type OrganizerMessage =
  | "moved"
  | "unchanged"
  | "saved"
  | ({ action: OrganizeLifecycleAction } & Named)
  | {
      action: OrganizeLifecycleAction;
      id: string;
      classes: ClassificationNode[];
    }
  | { action: OrganizeLifecycleAction; count: number };

export function organizerMessage(
  message: OrganizerMessage | undefined,
  t: TFunction<"organize">,
  language = "en",
) {
  if (!message) return "";
  if (message === "moved") return t("moved");
  if (message === "unchanged") return t("unchanged");
  if (message === "saved") return t("saved");
  if ("classes" in message) {
    const name = assetClassDisplayNames(
      message.classes,
      translatedDefaults(t),
      language,
    ).get(message.id);
    return t("deletedItem", { name });
  }
  if ("name" in message) {
    const name = displayName(message, language);
    switch (message.action) {
      case "archive":
        return t("archivedItem", { name });
      case "unarchive":
        return t("unarchivedItem", { name });
      case "delete":
        return t("deletedItem", { name });
    }
  }
  const { count } = message;
  switch (message.action) {
    case "archive":
      return t("archivedSelection", { count });
    case "unarchive":
      return t("unarchivedSelection", { count });
    case "delete":
      return t("deletedSelection", { count });
  }
}
