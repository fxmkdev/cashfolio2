import { useForm } from "@mantine/form";
import { createElement, useMemo, useState } from "react";
import { currencies } from "@/currencies";
import { useDialogSubmitState } from "@/hooks/use-dialog-submit-state";
import {
  normalizeDateInputValue,
  startOfUtcDay,
  startOfUtcMonth,
} from "@/shared/date";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  checkAccountBookNameLength,
  type AccountBookNameError,
} from "@/shared/accounts/account-book-creation";

export type NewAccountBookFormValues = {
  name: string;
  referenceCurrency: string | null;
  startDate: Date | string | null;
};

export type NewAccountBookSubmission = {
  name: string;
  referenceCurrency: string;
  startDate: string;
};

// Mantine keeps field errors until the next edit. Resolve their text on render
// so a language change also updates errors already on screen.
function FieldError({
  message,
}: {
  message: (t: TFunction<"onboarding">) => string;
}) {
  const { t } = useTranslation("onboarding");
  return message(t);
}

function validateStartDate(value: Date | string | null) {
  const startDate = normalizeDateInputValue(value);
  if (!startDate) {
    return createElement(FieldError, {
      message: (t) => (value ? t("dateInvalid") : t("dateRequired")),
    });
  }

  if (startOfUtcDay(startDate) > startOfUtcDay(new Date())) {
    return createElement(FieldError, { message: (t) => t("dateFuture") });
  }

  return null;
}

function useCurrencyOptions() {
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
    return Object.entries(currencies)
      .map(([code, name]) => ({
        value: code,
        label: `${code} – ${currencyName(code, name)}`,
      }))
      .sort((left, right) => left.value.localeCompare(right.value));
  }, [i18n.language, t]);
}

function nameLengthError({ max }: AccountBookNameError) {
  return createElement(FieldError, {
    message: (t) => t("nameTooLong", { max }),
  });
}

function validateName(value: string) {
  if (!value.trim())
    return createElement(FieldError, { message: (t) => t("nameRequired") });
  const error = checkAccountBookNameLength(value);
  return error ? nameLengthError(error) : null;
}

export function useNewAccountBookForm(
  submit: (
    values: NewAccountBookSubmission,
  ) => Promise<{ id: string } | AccountBookNameError>,
  onCreated: (id: string) => Promise<void>,
) {
  const { isSubmitting, runSubmit, submissionError } = useDialogSubmitState({
    captureErrors: true,
  });
  const [createdBookId, setCreatedBookId] = useState<string | null>(null);
  const currencyOptions = useCurrencyOptions();
  const form = useForm<NewAccountBookFormValues>({
    mode: "controlled",
    initialValues: {
      name: "",
      referenceCurrency: "CHF",
      startDate: startOfUtcMonth(new Date()),
    },
    validate: {
      name: validateName,
      referenceCurrency: (value) =>
        value
          ? null
          : createElement(FieldError, {
              message: (t) => t("currencyRequired"),
            }),
      startDate: validateStartDate,
    },
  });

  const onSubmit = form.onSubmit(async (values) => {
    const normalizedStartDate = normalizeDateInputValue(values.startDate);
    const referenceCurrency = values.referenceCurrency;
    if (!normalizedStartDate || !referenceCurrency) return;

    if (createdBookId) return;
    await runSubmit(async () => {
      const result = await submit({
        name: values.name.trim(),
        referenceCurrency,
        startDate: startOfUtcDay(normalizedStartDate).toISOString(),
      });
      if ("code" in result) {
        form.setFieldError("name", nameLengthError(result));
        return;
      }

      // A failed or cancelled redirect must never offer another creation.
      setCreatedBookId(result.id);
      await onCreated(result.id);
    });
  });

  return {
    form,
    currencyOptions,
    maxDate: startOfUtcDay(new Date()),
    isSubmitting,
    createdBookId,
    submitError: createdBookId ? null : submissionError,
    onSubmit,
  };
}
