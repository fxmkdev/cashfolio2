import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { RESOURCE_LIMITS } from "@/shared/resources/resource-limits";
import {
  Button,
  Group,
  Stack,
  TextInput,
  Modal,
  Text,
  Box,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { type UseFormReturnType, useForm } from "@mantine/form";
import { notifications } from "@mantine/notifications";
import { useEffect, useRef } from "react";
import { IconCheck } from "@tabler/icons-react";
import { MutationSubmitFeedback } from "@/components/dialogs/mutation-submit-feedback";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { CurrencySelect } from "@/components/controls/unit-select";
import { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import { useHydrated } from "@/hooks/use-hydrated";
import {
  getDateInputValueFormat,
  normalizeDateInputValue,
  startOfUtcDay,
} from "@/shared/date";
import { useUserLocale } from "@/user-locale-context";
import type { loadSettingsPageData } from "./-page-loader";

type SettingsPageData = Awaited<ReturnType<typeof loadSettingsPageData>>;

type SettingsFormValues = {
  name: string;
  referenceCurrency: string | null;
  startDate: Date | string | null;
};

function validateStartDate(
  value: Date | string | null,
  t: TFunction<"notifications">,
) {
  const startDate = normalizeDateInputValue(value);
  if (!startDate) {
    return value ? t("onboarding:dateInvalid") : t("onboarding:dateRequired");
  }

  const startDay = startOfUtcDay(startDate);
  if (startDay > startOfUtcDay(new Date())) {
    return t("onboarding:dateFuture");
  }

  return null;
}

function showSettingsSavedNotification(t: TFunction<"notifications">) {
  notifications.show({
    color: "green",
    icon: <IconCheck size={16} />,
    title: t("saved"),
    message: t("settingsSaved"),
    withBorder: true,
  });
}

function SettingsFormFields(args: {
  form: UseFormReturnType<SettingsFormValues>;
  onDiscard: () => void;
  isDisabled: boolean;
  isSubmitting: boolean;
  submitState: ReturnType<typeof useDialogSubmitState>;
  onRefreshConstraints?: () => Promise<void>;
  settings: SettingsPageData;
}) {
  const { t } = useTranslation("bookSettings");
  const userLocale = useUserLocale();

  return (
    <Stack gap="md">
      <TextInput
        label={t("onboarding:name")}
        withAsterisk
        disabled={args.isDisabled}
        {...args.form.getInputProps("name")}
      />

      <CurrencySelect
        label={t("onboarding:currency")}
        withAsterisk
        description={t("currencyHint")}
        inputWrapperOrder={["label", "input", "description", "error"]}
        allowDeselect={false}
        disabled={args.isDisabled}
        unitUsage={args.settings.unitUsage}
        selectedCurrency={args.form.values.referenceCurrency}
        compactLabels={false}
        {...args.form.getInputProps("referenceCurrency")}
      />

      <DateInput
        valueFormat={getDateInputValueFormat(userLocale)}
        dateParser={(value) => normalizeDateInputValue(value, userLocale)}
        label={t("onboarding:startDate")}
        withAsterisk
        description={t("startHint")}
        inputWrapperOrder={["label", "input", "description", "error"]}
        maxDate={startOfUtcDay(new Date())}
        disabled={args.isDisabled}
        {...args.form.getInputProps("startDate")}
      />

      <MutationSubmitFeedback
        state={args.submitState}
        onRefreshConstraints={args.onRefreshConstraints}
      />

      <Group>
        <Button
          type="submit"
          loading={args.isSubmitting}
          disabled={args.isDisabled || !args.form.isDirty()}
        >
          {t("saveChanges")}
        </Button>
        {args.form.isDirty() && (
          <Button
            variant="subtle"
            color="gray"
            disabled={args.isDisabled}
            onClick={args.onDiscard}
          >
            {t("discard")}
          </Button>
        )}
      </Group>
    </Stack>
  );
}

export function SettingsPageView(args: {
  accountBookId: string;
  settings: SettingsPageData;
  onSubmit: (values: {
    name: string;
    referenceCurrency: string;
    startDate: string;
  }) => Promise<void>;
  onRefreshConstraints?: () => Promise<void>;
}) {
  const { settings } = args;
  const isHydrated = useHydrated();
  const { t } = useTranslation("notifications");
  const submitState = useDialogSubmitState({
    captureErrors: true,
    onRefreshConstraints: args.onRefreshConstraints,
  });
  const { isSubmitting, runSubmit, clearSubmissionError } = submitState;

  const form = useForm<SettingsFormValues>({
    mode: "controlled",
    initialValues: {
      name: settings.name,
      referenceCurrency: settings.referenceCurrency,
      startDate: settings.startDate,
    },
    validate: {
      name: (value) =>
        value.trim().length === 0
          ? t("onboarding:nameRequired")
          : value.trim().length > RESOURCE_LIMITS.name
            ? t("onboarding:nameTooLong", { max: RESOURCE_LIMITS.name })
            : null,
      referenceCurrency: (value) =>
        value ? null : t("onboarding:currencyRequired"),
      startDate: (value) => validateStartDate(value, t),
    },
  });
  const guard = useUnsavedChangesGuard(form.isDirty());
  const formRef = useRef(form);
  formRef.current = form;

  useEffect(() => {
    const current = formRef.current;
    const dirty = current.isDirty();
    current.setInitialValues({
      name: settings.name,
      referenceCurrency: settings.referenceCurrency,
      startDate: settings.startDate,
    });
    if (!dirty) current.reset();
  }, [settings]);

  return (
    <Box maw={520}>
      <form
        onSubmit={form.onSubmit(async (values) => {
          const normalizedStartDate = normalizeDateInputValue(values.startDate);
          const referenceCurrency = values.referenceCurrency;
          if (!normalizedStartDate || !referenceCurrency) {
            return;
          }

          clearSubmissionError();
          await runSubmit(async () => {
            await args.onSubmit({
              name: values.name.trim(),
              referenceCurrency,
              startDate: startOfUtcDay(normalizedStartDate).toISOString(),
            });
            const saved = {
              ...values,
              name: values.name.trim(),
              startDate: startOfUtcDay(normalizedStartDate),
            };
            form.setInitialValues(saved);
            form.reset();
            showSettingsSavedNotification(t);
          });
        })}
      >
        <SettingsFormFields
          form={form}
          onDiscard={() => {
            clearSubmissionError();
            form.reset();
          }}
          isDisabled={!isHydrated || isSubmitting}
          isSubmitting={isSubmitting}
          submitState={submitState}
          onRefreshConstraints={args.onRefreshConstraints}
          settings={settings}
        />
      </form>
      <Modal
        opened={guard.isConfirmationOpen}
        onClose={guard.cancel}
        title={t("bookSettings:discard")}
        closeButtonProps={{ "aria-label": t("common:close") }}
      >
        <Stack>
          <Text>{t("bookSettings:discardWarning")}</Text>
          <Group justify="end">
            <Button variant="default" onClick={guard.cancel}>
              {t("common:cancel")}
            </Button>
            <Button color="red" onClick={guard.confirm}>
              {t("bookSettings:discard")}
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Box>
  );
}
