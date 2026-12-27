import type { TFunction } from "i18next";
import type { OrganizeLifecycleAction } from "@/shared/hierarchy-organize/types";

export type OrganizerMessage =
  | "moved"
  | "unchanged"
  | "saved"
  | { action: OrganizeLifecycleAction; name: string }
  | { action: OrganizeLifecycleAction; count: number };

export function organizerMessage(
  message: OrganizerMessage | undefined,
  t: TFunction<"organize">,
) {
  if (!message) return "";
  if (message === "moved") return t("moved");
  if (message === "unchanged") return t("unchanged");
  if (message === "saved") return t("saved");
  if ("name" in message) {
    const { name } = message;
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
