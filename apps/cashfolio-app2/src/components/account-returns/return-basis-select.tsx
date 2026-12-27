import { useTranslation } from "react-i18next";
import { Group, Select, Text } from "@mantine/core";
import type { AccountReturnBasis } from "@/shared/accounts/account-returns";

export function ReturnBasisSelect({
  value,
  onChange,
}: {
  value: AccountReturnBasis;
  onChange: (basis: AccountReturnBasis) => void;
}) {
  const { t } = useTranslation("reports");

  return (
    <Group gap="xs" wrap="nowrap">
      <Text size="sm">{t("reports:returnBasis")}</Text>
      <Select
        aria-label={t("reports:returnBasis")}
        w={150}
        value={value}
        allowDeselect={false}
        data={[
          { value: "annualized", label: t("reports:annualized") },
          { value: "cumulative", label: t("reports:cumulative") },
        ]}
        onChange={(next) => {
          if (next === "annualized" || next === "cumulative") onChange(next);
        }}
      />
    </Group>
  );
}
