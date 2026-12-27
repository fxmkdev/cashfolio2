import { Select, type SelectProps } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { AccountType, EquityAccountSubtype } from "@/.prisma-client/enums";

export function CategoryTypeField(props: SelectProps) {
  const { t } = useTranslation("accounts");
  return (
    <Select
      label={t("common:type")}
      withAsterisk
      withAlignedLabels
      allowDeselect={false}
      disabled
      data={[
        {
          group: t("organize:categoriesLabel"),
          items: [
            {
              value: `${AccountType.EQUITY}-${EquityAccountSubtype.INCOME}`,
              label: t("accounts:income"),
            },
            {
              value: `${AccountType.EQUITY}-${EquityAccountSubtype.EXPENSE}`,
              label: t("accounts:expense"),
            },
          ],
        },
        {
          group: t("accounts:system"),
          items: [
            {
              value: `${AccountType.EQUITY}-${EquityAccountSubtype.OPENING_BALANCES}`,
              label: t("accounts:openingBalances"),
            },
          ],
        },
      ]}
      {...props}
    />
  );
}
