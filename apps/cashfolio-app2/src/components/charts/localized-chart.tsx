import { AG_CHARTS_LOCALE_DE_DE } from "ag-charts-locale";
import { AgCharts } from "ag-charts-react";
import { useMemo, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";

export function LocalizedChart({
  options,
  ...props
}: ComponentProps<typeof AgCharts>) {
  const { i18n } = useTranslation();
  const language = i18n.language;
  const localized = useMemo(
    () =>
      language === "de"
        ? {
            ...options,
            locale: {
              ...options.locale,
              localeText: {
                ...AG_CHARTS_LOCALE_DE_DE,
                ...options.locale?.localeText,
              },
            },
          }
        : options,
    [options, language],
  );

  return <AgCharts options={localized} {...props} />;
}
