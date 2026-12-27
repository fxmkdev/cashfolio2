import { Select } from "@mantine/core";
import { useTranslation } from "react-i18next";
import type { DisplayLanguage } from "@/i18n";
import { languageNames } from "@/shared/users/display-language";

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
