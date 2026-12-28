import { Button, Stack, Text, TextInput } from "@mantine/core";
import { IconLanguage } from "@tabler/icons-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useBookNames } from "@/book-names-context";
import type { DisplayLanguage } from "@/i18n";
import type { NameTranslations } from "@/shared/name-translations";
import { languageNames } from "@/shared/users/display-language";
import { RESOURCE_LIMITS } from "@/shared/resources/resource-limits";

export function NameTranslationFields({
  languages,
  defaultValue = {},
  onChange,
  disabled,
}: {
  languages?: DisplayLanguage[];
  defaultValue?: NameTranslations;
  onChange: (translations: NameTranslations) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation("common");
  const book = useBookNames();
  const enabled = languages ?? book.languages;
  const [values, setValues] = useState(defaultValue);
  const [open, setOpen] = useState(() =>
    enabled.some((language) => !!values[language]),
  );
  if (enabled.length < 2 && !enabled.some((language) => defaultValue[language]))
    return null;
  return (
    <Stack gap="xs" mt="xs">
      <Button
        variant="subtle"
        size="compact-sm"
        w="fit-content"
        leftSection={<IconLanguage size={16} />}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {t("nameTranslations")}
      </Button>
      {open && (
        <>
          <Text size="xs" c="dimmed">
            {t("nameFallback")}
          </Text>
          {enabled.map((language) => (
            <TextInput
              key={language}
              label={languageNames[language]}
              value={values[language] ?? ""}
              disabled={disabled}
              maxLength={RESOURCE_LIMITS.name}
              onChange={(event) => {
                const next = {
                  ...values,
                  [language]: event.currentTarget.value,
                };
                setValues(next);
                onChange(next);
              }}
            />
          ))}
        </>
      )}
    </Stack>
  );
}
