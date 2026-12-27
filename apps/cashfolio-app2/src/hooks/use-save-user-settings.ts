import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import type { DisplayLanguage } from "@/i18n";

export function useSaveUserSettings() {
  const router = useRouter();
  const { i18n } = useTranslation();
  return async (data: {
    language?: DisplayLanguage | null;
    locale?: string;
    name?: string;
    avatarUrl?: string;
  }) => {
    const { updateAuthenticatedUserSettings } =
      await import("@/server/user-profile");
    const { displayLanguage } = await updateAuthenticatedUserSettings({ data });
    if (displayLanguage !== i18n.language)
      await i18n.changeLanguage(displayLanguage);
    await router.invalidate();
  };
}
