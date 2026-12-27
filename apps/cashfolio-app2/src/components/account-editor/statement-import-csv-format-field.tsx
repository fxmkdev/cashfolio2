import { useTranslation } from "react-i18next";
import {
  Group,
  Input,
  Textarea,
  type TextareaProps,
  Popover,
  Tooltip,
  ActionIcon,
  Stack,
  Text,
  Box,
  Code,
  CopyButton,
  Button,
} from "@mantine/core";
import { IconInfoCircle, IconCheck, IconCopy } from "@tabler/icons-react";

const STATEMENT_IMPORT_CSV_FORMAT_EXAMPLE = JSON.stringify(
  {
    hasHeader: true,
    delimitersToGuess: [",", ";"],
    columns: [
      "date",
      "amount",
      "original amount",
      "original currency",
      "exchange rate",
      "description",
    ],
    dateFormat: "yyyy-MM-dd",
    numberFormat: {
      decimalSeparator: ".",
    },
  },
  null,
  2,
);

const STATEMENT_IMPORT_CSV_FORMAT_HELP_VIEWPORT_PADDING = 12;

function StatementImportCsvFormatHelp() {
  const { t } = useTranslation("csvFormat");
  return (
    <Popover
      width={420}
      position="bottom-start"
      withArrow
      shadow="md"
      withinPortal
      middlewares={{
        flip: true,
        shift: { padding: STATEMENT_IMPORT_CSV_FORMAT_HELP_VIEWPORT_PADDING },
      }}
    >
      <Popover.Target>
        <Tooltip label={t("help")}>
          <ActionIcon aria-label={t("help")} size="sm" variant="subtle">
            <IconInfoCircle size={16} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <Stack gap="xs">
          <Text size="sm">{t("instructions")}</Text>
          <Box mah="32vh" style={{ overflow: "auto" }}>
            <Code block>{STATEMENT_IMPORT_CSV_FORMAT_EXAMPLE}</Code>
          </Box>
          <CopyButton value={STATEMENT_IMPORT_CSV_FORMAT_EXAMPLE}>
            {({ copied, copy }) => (
              <Button
                leftSection={
                  copied ? <IconCheck size={16} /> : <IconCopy size={16} />
                }
                onClick={copy}
                size="xs"
                variant="light"
              >
                {copied ? t("copied") : t("copy")}
              </Button>
            )}
          </CopyButton>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}

export function StatementImportCsvFormatField({
  inputId,
  inputProps,
}: {
  inputId: string;
  inputProps: TextareaProps;
}) {
  const { t } = useTranslation("csvFormat");
  return (
    <Stack gap={4}>
      <Group gap={4}>
        <Input.Label htmlFor={inputId}>{t("field")}</Input.Label>
        <StatementImportCsvFormatHelp />
      </Group>
      <Textarea
        id={inputId}
        description={t("hint")}
        placeholder={t("placeholder")}
        autosize
        minRows={6}
        maxRows={12}
        {...inputProps}
      />
    </Stack>
  );
}
