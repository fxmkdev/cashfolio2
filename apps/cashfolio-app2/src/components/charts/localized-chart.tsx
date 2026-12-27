import {
  AG_CHARTS_LOCALE_DE_DE,
  AG_CHARTS_LOCALE_ES_ES,
} from "ag-charts-locale";
import { AgCharts } from "ag-charts-react";
import { useMemo, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";

export function LocalizedChart({
  options,
  ...props
}: ComponentProps<typeof AgCharts>) {
  const { i18n } = useTranslation();
  const localeText =
    i18n.language === "de"
      ? AG_CHARTS_LOCALE_DE_DE
      : i18n.language === "es"
        ? AG_CHARTS_LOCALE_ES_ES
        : undefined;
  const localized = useMemo(
    () =>
      localeText
        ? {
            ...options,
            locale: {
              ...options.locale,
              localeText: {
                ...localeText,
                ...options.locale?.localeText,
              },
            },
          }
        : options,
    [options, localeText],
  );

  return <AgCharts options={localized} {...props} />;
}
