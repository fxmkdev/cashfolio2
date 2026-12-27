import { useMemo } from "react";
import { useTranslation } from "react-i18next";

export function useCurrencyLabel() {
  const { t, i18n } = useTranslation("onboarding");
  return useMemo(() => {
    const names = new Intl.DisplayNames(i18n.language, {
      type: "currency",
      fallback: "none",
    });
    const currencyName = (code: string, name: string) => {
      if (i18n.language === "en") return name;
      // Some local currencies have no localized name in Intl.DisplayNames.
      if (code === "GGP") return t("guernseyPound");
      if (code === "IMP") return t("manxPound");
      if (code === "JEP") return t("jerseyPound");
      return names.of(code) ?? name;
    };
    return (code: string, name: string | undefined) =>
      name ? `${code} – ${currencyName(code, name)}` : code;
  }, [i18n.language, t]);
}
