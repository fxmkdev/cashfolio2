import {
  Button,
  Container,
  Group,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { LinkButton } from "@/components/navigation/link-button";
import { LanguageSelect } from "@/components/controls/language-select";
import { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import type { DisplayLanguage } from "@/i18n";
import { DateInput } from "@mantine/dates";
import type { UseFormReturnType } from "@mantine/form";
import { IconPlus } from "@tabler/icons-react";
import type { FormEventHandler, ReactNode } from "react";
import {
  getDateInputValueFormat,
  normalizeDateInputValue,
} from "@/shared/date";
import type { UserLocale } from "@/user-locale";
import type { NewAccountBookFormValues } from "./-use-new-account-book-form";

export type NewAccountBookPageViewProps = {
  form: UseFormReturnType<NewAccountBookFormValues>;
  userLocale: UserLocale;
  currencyOptions: { value: string; label: string }[];
  languageSettings?: {
    language: string | null;
    enabledLanguages: DisplayLanguage[];
    onChange: (language: DisplayLanguage | null) => Promise<void>;
  };
  actions: ReactNode;
  maxDate: Date;
  isSubmitting: boolean;
  createdBookId: string | null;
  submitError: { isUncertainOutcome: boolean } | null;
  onSubmit: FormEventHandler<HTMLFormElement>;
};

export function NewAccountBookPageView({
  form,
  userLocale,
  currencyOptions,
  languageSettings,
  actions,
  maxDate,
  isSubmitting: creating,
  createdBookId,
  submitError,
  onSubmit,
}: NewAccountBookPageViewProps) {
  const { t } = useTranslation("onboarding");
  const { isSubmitting: savingLanguage, runSubmit } = useDialogSubmitState();
  const [languageFailed, setLanguageFailed] = useState(false);
  const isSubmitting = creating || savingLanguage;

  if (createdBookId && !creating) {
    return (
      <Container size="xs" py="xl">
        <Stack>
          <Title order={2}>{t("created")}</Title>
          <LinkButton
            to="/$accountBookId/accounts"
            params={{ accountBookId: createdBookId }}
            search={{ tab: "BALANCE", mode: "active" }}
            reloadDocument
          >
            {t("openBook")}
          </LinkButton>
        </Stack>
      </Container>
    );
  }
  return (
    <Container size="xs" py="xl">
      <Stack gap="lg">
        <Group justify="space-between" align="center">
          <Title order={2}>{t("heading")}</Title>
          {actions}
        </Group>

        {languageSettings && (
          <Stack gap="xs">
            <LanguageSelect
              enabledLanguages={languageSettings.enabledLanguages}
              value={languageSettings.language}
              disabled={isSubmitting}
              onChange={(language) => {
                void runSubmit(async () => {
                  setLanguageFailed(false);
                  try {
                    await languageSettings.onChange(language);
                  } catch {
                    setLanguageFailed(true);
                  }
                });
              }}
            />
            {languageFailed && (
              <Text role="alert" size="sm" c="red">
                {t("languageError")}
              </Text>
            )}
          </Stack>
        )}
        <form onSubmit={onSubmit}>
          <Stack gap="md">
            <TextInput
              label={t("name")}
              withAsterisk
              disabled={isSubmitting}
              {...form.getInputProps("name")}
            />

            <Select
              label={t("currency")}
              nothingFoundMessage={t("noCurrency")}
              withAsterisk
              searchable
              allowDeselect={false}
              disabled={isSubmitting}
              data={currencyOptions}
              {...form.getInputProps("referenceCurrency")}
            />

            <DateInput
              valueFormat={getDateInputValueFormat(userLocale)}
              dateParser={(value) => normalizeDateInputValue(value, userLocale)}
              label={t("startDate")}
              withAsterisk
              maxDate={maxDate}
              disabled={isSubmitting}
              {...form.getInputProps("startDate")}
            />

            {submitError && (
              <Text role="alert" size="sm" c="red">
                {submitError.isUncertainOutcome
                  ? t("createUncertain")
                  : t("createError")}
              </Text>
            )}

            <Group justify="end">
              {submitError?.isUncertainOutcome && (
                <LinkButton to="/" reloadDocument variant="default">
                  {t("checkBooks")}
                </LinkButton>
              )}
              <Button
                type="submit"
                loading={creating}
                disabled={isSubmitting}
                leftSection={<IconPlus size={16} />}
              >
                {t("create")}
              </Button>
            </Group>
          </Stack>
        </form>
      </Stack>
    </Container>
  );
}
