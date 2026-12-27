import { useCurrencyLabel } from "./use-currency-label";
import { useTranslation } from "react-i18next";
import { Select, type SelectProps } from "@mantine/core";
import { forwardRef, useMemo } from "react";
import type { AccountBookUnitUsage } from "@/shared/accounts/account-book-unit-usage";
import {
  buildCryptocurrencySelectData,
  buildCurrencySelectData,
  localizedUnitGroups,
  type UnitSelectData,
} from "./unit-select-options";

function useUnitSelectProps(data: UnitSelectData) {
  const { t } = useTranslation("common");
  return useMemo(
    () => ({
      data: localizedUnitGroups(data, t),
      nothingFoundMessage: t("nothingFound"),
    }),
    [data, t],
  );
}

type CurrencySelectProps = Omit<SelectProps, "data"> & {
  unitUsage?: AccountBookUnitUsage;
  usedCurrencies?: readonly (string | null | undefined)[];
  selectedCurrency?: string | null;
  selectedCurrencies?: readonly (string | null | undefined)[];
  compactLabels?: boolean;
};

type CryptocurrencySelectProps = Omit<SelectProps, "data"> & {
  unitUsage?: AccountBookUnitUsage;
  usedCryptocurrencies?: readonly (string | null | undefined)[];
  selectedCryptocurrency?: string | null;
  selectedCryptocurrencies?: readonly (string | null | undefined)[];
  compactLabels?: boolean;
};

export const CurrencySelect = forwardRef<HTMLInputElement, CurrencySelectProps>(
  function CurrencySelect(
    {
      unitUsage,
      usedCurrencies,
      selectedCurrency,
      selectedCurrencies,
      compactLabels = true,
      searchable = true,
      ...props
    },
    ref,
  ) {
    const formatLabel = useCurrencyLabel();
    const data = useMemo(
      () =>
        buildCurrencySelectData({
          formatLabel,
          unitUsage,
          usedCurrencies,
          selectedCurrencies:
            selectedCurrencies ??
            (selectedCurrency === undefined ? undefined : [selectedCurrency]),
          compactLabels,
        }),
      [
        formatLabel,
        compactLabels,
        selectedCurrencies,
        selectedCurrency,
        unitUsage,
        usedCurrencies,
      ],
    );

    return (
      <Select
        ref={ref}
        searchable={searchable}
        {...useUnitSelectProps(data)}
        {...props}
      />
    );
  },
);

export const CryptocurrencySelect = forwardRef<
  HTMLInputElement,
  CryptocurrencySelectProps
>(function CryptocurrencySelect(
  {
    unitUsage,
    usedCryptocurrencies,
    selectedCryptocurrency,
    selectedCryptocurrencies,
    compactLabels = true,
    searchable = true,
    ...props
  },
  ref,
) {
  const data = useMemo(
    () =>
      buildCryptocurrencySelectData({
        unitUsage,
        usedCryptocurrencies,
        selectedCryptocurrencies:
          selectedCryptocurrencies ??
          (selectedCryptocurrency === undefined
            ? undefined
            : [selectedCryptocurrency]),
        compactLabels,
      }),
    [
      compactLabels,
      selectedCryptocurrencies,
      selectedCryptocurrency,
      unitUsage,
      usedCryptocurrencies,
    ],
  );

  return (
    <Select
      ref={ref}
      searchable={searchable}
      {...useUnitSelectProps(data)}
      {...props}
    />
  );
});
