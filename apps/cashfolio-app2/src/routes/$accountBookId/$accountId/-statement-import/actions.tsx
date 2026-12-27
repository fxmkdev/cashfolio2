import { useTranslation } from "react-i18next";
import { Button, Group, Tooltip } from "@mantine/core";
import { IconFileImport } from "@tabler/icons-react";

export function StatementImportActions({
  draftsLength,
  includedCount,
  importDisabled,
  isSubmitting,
  onImport,
}: {
  draftsLength: number;
  includedCount: number;
  importDisabled: boolean;
  isSubmitting: boolean;
  onImport: () => void;
}) {
  const { t } = useTranslation("statement");
  return (
    <Group justify="end">
      <Tooltip
        label={
          importDisabled && draftsLength > 0
            ? includedCount === 0
              ? t("none")
              : t("notReady")
            : t("submit")
        }
        disabled={!importDisabled || draftsLength === 0}
      >
        <span>
          <Button
            leftSection={<IconFileImport size={16} />}
            loading={isSubmitting}
            disabled={importDisabled}
            onClick={onImport}
          >
            {t("submit")}
          </Button>
        </span>
      </Tooltip>
    </Group>
  );
}
