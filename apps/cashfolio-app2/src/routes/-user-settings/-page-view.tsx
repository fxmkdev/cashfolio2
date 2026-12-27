import type { TFunction } from "i18next";
import { LanguageSelect } from "@/components/controls/language-select";
import type { DisplayLanguage } from "@/i18n";
import { useTranslation } from "react-i18next";
import {
  Avatar,
  Button,
  Group,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { useForm, type UseFormReturnType } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { IconArrowLeft, IconCheck } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { LinkButton } from "@/components/navigation/link-button";
import { NarrowPageShell } from "@/components/layout/narrow-page-shell";
import { TopPageHeader } from "@/components/layout/top-page-header";
import { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import {
  isSupportedUserLocale,
  resolveSupportedUserLocale,
  USER_LOCALE_OPTIONS,
} from "@/user-locale";
import type { loadUserSettingsPageData } from "./-page-loader";
import type { UserSettingsReturnTarget } from "./-return-target";

type UserSettingsPageData = Awaited<
  ReturnType<typeof loadUserSettingsPageData>
>;

type UserSettingsFormValues = {
  name: string;
  avatarUrl: string;
  locale: string;
  language: DisplayLanguage | null;
};

function initialValues(settings: UserSettingsPageData): UserSettingsFormValues {
  return {
    name: settings.name,
    avatarUrl: settings.avatarUrl,
    locale: settings.locale,
    language:
      settings.language === null
        ? null
        : (settings.enabledLanguages.find(
            (code) => code === settings.language,
          ) ?? "en"),
  };
}

export function changedSettings(
  settings: UserSettingsPageData,
  values: UserSettingsFormValues,
  localeSelected = false,
) {
  const initial = initialValues(settings);
  return {
    ...(values.language !== initial.language && { language: values.language }),
    ...((localeSelected || values.locale !== initial.locale) && {
      locale: values.locale,
    }),
    ...(settings.profileAvailable &&
      values.name !== initial.name && { name: values.name.trim() }),
    ...(settings.profileAvailable &&
      values.avatarUrl !== initial.avatarUrl && {
        avatarUrl: values.avatarUrl.trim(),
      }),
  };
}

const userLocaleOptionByValue = new Map(
  USER_LOCALE_OPTIONS.map((option) => [option.value, option]),
);

function validateAvatarUrl(value: string, t: TFunction<"userSettings">) {
  const normalized = value.trim();
  if (normalized.length === 0) {
    return null;
  }
  if (normalized.length > 2048) {
    return t("avatarTooLong", { max: 2048 });
  }

  let url: URL;
  try {
    url = new URL(normalized);
  } catch {
    return t("invalidAvatar");
  }

  return url.protocol === "http:" || url.protocol === "https:"
    ? null
    : t("avatarProtocol");
}

function showSettingsSavedNotification(t: TFunction<"userSettings">) {
  notifications.show({
    color: "green",
    icon: <IconCheck size={16} />,
    title: t("savedTitle"),
    message: t("saved"),
    withBorder: true,
  });
}

type UserSettingsPageProps = {
  returnTarget: UserSettingsReturnTarget | null;
  settings: UserSettingsPageData;
  onSubmit: (values: Partial<UserSettingsFormValues>) => Promise<void>;
};

function useUserSettingsForm({ settings, onSubmit }: UserSettingsPageProps) {
  const { t, i18n } = useTranslation("userSettings");
  const { isSubmitting, runSubmit } = useDialogSubmitState();
  const [submitError, setSubmitError] = useState(false);
  const localeSelected = useRef(false);
  const form = useForm<UserSettingsFormValues>({
    mode: "controlled",
    initialValues: initialValues(settings),
    validate: {
      name: (value) =>
        value !== settings.name && value.trim().length > 128
          ? t("nameTooLong", { max: 128 })
          : null,
      avatarUrl: (value) =>
        value === settings.avatarUrl ? null : validateAvatarUrl(value, t),
      locale: (value) =>
        isSupportedUserLocale(value) ? null : t("invalidFormat"),
    },
  });

  useEffect(() => {
    form.setValues(initialValues(settings));
    form.resetDirty();
    localeSelected.current = false;
    setSubmitError(false);
    // Mantine's form object is intentionally omitted to reset only when loader data changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  const submit = form.onSubmit(async (values) => {
    setSubmitError(false);
    await runSubmit(async () => {
      try {
        const changes = changedSettings(
          settings,
          values,
          localeSelected.current,
        );
        if (Object.keys(changes).length) await onSubmit(changes);
        localeSelected.current = false;
        showSettingsSavedNotification(i18n.getFixedT(null, "userSettings"));
      } catch {
        setSubmitError(true);
      }
    });
  });
  function onLocaleSelect() {
    // Reselecting the browser format pins it even when onChange doesn't fire.
    localeSelected.current = true;
  }
  return { form, isSubmitting, submitError, submit, onLocaleSelect };
}

function useLocaleOptions() {
  const { i18n } = useTranslation();
  return useMemo(() => {
    if (i18n.language === "en") return USER_LOCALE_OPTIONS;
    const names = new Intl.DisplayNames(i18n.language, {
      type: "language",
      languageDisplay: "standard",
    });
    return USER_LOCALE_OPTIONS.map((option) => ({
      ...option,
      label: names.of(option.value) ?? option.label,
    })).sort((a, b) => a.label.localeCompare(b.label, i18n.language));
  }, [i18n.language]);
}

function ProfileFields({
  settings,
  form,
  isSubmitting,
}: {
  settings: UserSettingsPageData;
  form: UseFormReturnType<UserSettingsFormValues>;
  isSubmitting: boolean;
}) {
  const { t } = useTranslation("userSettings");
  if (!settings.profileAvailable)
    return (
      <Text c="dimmed" size="sm">
        {t("profileUnavailable")}
      </Text>
    );
  const avatarUrl = form.values.avatarUrl.trim();
  return (
    <>
      <Group align="center" gap="md">
        <Avatar src={avatarUrl || null} alt="" size={64} radius="xl">
          {settings.initials}
        </Avatar>
        <Stack gap={2}>
          <Text fw={600}>{t("profile")}</Text>
          <Text size="sm" c="dimmed">
            {t("description")}
          </Text>
        </Stack>
      </Group>

      <TextInput
        label={t("name")}
        disabled={isSubmitting}
        {...form.getInputProps("name")}
      />

      <TextInput
        label={t("avatar")}
        placeholder="https://example.com/avatar.png"
        disabled={isSubmitting}
        {...form.getInputProps("avatarUrl")}
      />
    </>
  );
}

export function UserSettingsPageView(args: UserSettingsPageProps) {
  const { t } = useTranslation("userSettings");
  const { returnTarget, settings } = args;
  const { form, isSubmitting, submitError, submit, onLocaleSelect } =
    useUserSettingsForm(args);
  const localeOptions = useLocaleOptions();
  const selectedLocale = resolveSupportedUserLocale(form.values.locale);
  const selectedLocaleOption = selectedLocale
    ? userLocaleOptionByValue.get(selectedLocale)
    : null;

  return (
    <NarrowPageShell py="xl">
      <TopPageHeader
        heading={<Title order={2}>{t("heading")}</Title>}
        actions={
          returnTarget ? (
            <LinkButton
              leftSection={<IconArrowLeft size={16} />}
              to={returnTarget.href}
              variant="default"
            >
              {returnTarget.accountBookName === null
                ? t("backToAdmin")
                : t("common:backToBook", {
                    name: returnTarget.accountBookName,
                  })}
            </LinkButton>
          ) : null
        }
      />

      <form onSubmit={submit}>
        <Stack gap="md">
          <ProfileFields
            settings={settings}
            form={form}
            isSubmitting={isSubmitting}
          />
          <LanguageSelect
            enabledLanguages={settings.enabledLanguages}
            value={form.values.language}
            disabled={isSubmitting}
            onChange={(language) => form.setFieldValue("language", language)}
          />
          <Select
            label={t("regionalFormat")}
            description={
              selectedLocaleOption
                ? t("example", { sample: selectedLocaleOption.sample })
                : t("chooseFormat")
            }
            withAsterisk
            allowDeselect={false}
            disabled={isSubmitting}
            searchable
            nothingFoundMessage={t("noFormat")}
            data={localeOptions}
            onOptionSubmit={onLocaleSelect}
            {...form.getInputProps("locale")}
          />

          {submitError && (
            <Text role="alert" size="sm" c="red">
              {t("saveError")}
            </Text>
          )}

          <Group justify="end">
            <Button
              type="submit"
              loading={isSubmitting}
              disabled={isSubmitting}
            >
              {t("save")}
            </Button>
          </Group>
        </Stack>
      </form>
    </NarrowPageShell>
  );
}
