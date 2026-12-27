import { Select } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { DisplayLanguage } from "@/i18n";

const languageNames = { en: "English", de: "Deutsch" };

export function LanguageSelect({
  enabledLanguages,
  value,
  onChange,
  disabled,
}: {
  enabledLanguages: DisplayLanguage[];
  value: string | null;
  onChange: (language: DisplayLanguage | null) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation("common");
  return (
    <Select
      label={t("language")}
      allowDeselect={false}
      disabled={disabled}
      data={[
        { value: "browser", label: t("browserLanguage") },
        ...enabledLanguages.map((code) => ({
          value: code,
          label: languageNames[code],
        })),
      ]}
      value={
        value === null
          ? "browser"
          : (enabledLanguages.find((code) => code === value) ?? "en")
      }
      onChange={(next) => {
        if (next === "browser") onChange(null);
        else {
          const language = enabledLanguages.find((code) => code === next);
          if (language) onChange(language);
        }
      }}
    />
  );
}
