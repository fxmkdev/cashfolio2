import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { normalizeUnsignedDecimalText } from "@/shared/units/decimal-text";
import { NumericFormat } from "react-number-format";
import { useMemo, type ComponentPropsWithRef } from "react";
import { NumberInput, TextInput } from "@mantine/core";
import { useUserLocale } from "@/user-locale-context";

export type FormattedNumberInputProps = ComponentPropsWithRef<
  typeof NumberInput
> & {
  locale?: string;
};

export function FormattedNumberInput({
  locale,
  ...props
}: FormattedNumberInputProps) {
  const userLocale = useUserLocale();
  const resolvedLocale = locale ?? userLocale;
  const { thousandSeparator, decimalSeparator } = useMemo(
    () => getNumberFormatSymbols(resolvedLocale),
    [resolvedLocale],
  );

  return (
    <NumberInput
      {...props}
      valueIsNumericString={true}
      thousandSeparator={thousandSeparator}
      decimalSeparator={decimalSeparator}
      inputMode="decimal"
    />
  );
}

export function getNumberFormatSymbols(locale: string) {
  const numberFormat = new Intl.NumberFormat(locale);

  const thousandSeparator = numberFormat
    .formatToParts(10_000)
    .find((x) => x.type === "group")?.value;
  const decimalSeparator = numberFormat
    .formatToParts(1.1)
    .find((x) => x.type === "decimal")?.value;

  if (!decimalSeparator) {
    throw new Error(`decimalSeparator not found for locale ${locale}`);
  }

  return { thousandSeparator, decimalSeparator };
}

// Mantine NumberInput can coerce text to a floating-point number on blur.
export function DecimalTextInput({
  locale,
  onChange,
  ref,
  ...props
}: Omit<
  ComponentPropsWithRef<typeof TextInput>,
  "value" | "onChange" | "defaultValue" | "type"
> & {
  locale?: string;
  value?: string;
  onChange: (value: string) => void;
}) {
  const userLocale = useUserLocale();
  const { t } = useTranslation("transactions");
  const resolvedLocale = locale ?? userLocale;
  const format = useMemo(
    () => ({
      ...getNumberFormatSymbols(resolvedLocale),
      thousandsGroupStyle:
        resolvedLocale === "en-IN" ? ("lakh" as const) : ("thousand" as const),
    }),
    [resolvedLocale],
  );
  return (
    <NumericFormat
      {...props}
      {...format}
      customInput={TextInput}
      getInputRef={ref}
      inputMode="decimal"
      valueIsNumericString
      allowNegative={false}
      value={props.value ?? ""}
      onPaste={(event) => {
        const text = event.clipboardData.getData("text").trim();
        const { value, selectionStart, selectionEnd } = event.currentTarget;
        const remaining =
          value.slice(0, selectionStart ?? 0) +
          value.slice(selectionEnd ?? value.length);
        if (
          normalizeUnsignedDecimalText(text, format) === null ||
          (remaining.includes(format.decimalSeparator) &&
            text.includes(format.decimalSeparator))
        ) {
          event.preventDefault();
          notifications.show({
            color: "red",
            message: t("invalidAmountPaste", {
              example: new Intl.NumberFormat(resolvedLocale).format(12345.67),
            }),
          });
        }
      }}
      onValueChange={({ value }, source) => {
        if (source.source === "event") onChange(value);
      }}
    />
  );
}
