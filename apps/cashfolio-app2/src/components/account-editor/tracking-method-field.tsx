import { useTranslation } from "react-i18next";
import {
  ActionIcon,
  Group,
  Input,
  Popover,
  Select,
  type SelectProps,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import { useId, useRef, useState } from "react";
import {
  accountTrackingMethodOptions,
  getAccountTrackingMethodLabel,
} from "../../shared/accounts/account-tracking-method";

export function TrackingMethodField(props: SelectProps) {
  const { t } = useTranslation("common");
  const inputId = useId();
  const helpButtonRef = useRef<HTMLButtonElement>(null);
  const [helpOpened, setHelpOpened] = useState(false);

  return (
    <Stack gap={4}>
      <Group gap={4}>
        <Input.Label htmlFor={inputId}>{t("accounts:tracking")}</Input.Label>
        <Popover
          opened={helpOpened}
          onChange={setHelpOpened}
          width={300}
          position="bottom-start"
          withArrow
          shadow="md"
          withinPortal
          trapFocus
          returnFocus
          middlewares={{ flip: true, shift: { padding: 12 } }}
        >
          <Popover.Target>
            <ActionIcon
              ref={helpButtonRef}
              aria-label={t("accounts:trackingHelp")}
              size="sm"
              variant="subtle"
              data-mantine-stop-propagation={helpOpened || undefined}
              onClick={() => setHelpOpened((opened) => !opened)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && helpOpened) {
                  event.preventDefault();
                  event.stopPropagation();
                  setHelpOpened(false);
                }
              }}
            >
              <IconInfoCircle size={16} />
            </ActionIcon>
          </Popover.Target>
          <Tooltip
            target={helpButtonRef}
            label={t("accounts:trackingHelp")}
            disabled={helpOpened}
          />
          <Popover.Dropdown data-mantine-stop-propagation>
            <Text size="sm">{t("accounts:trackingHint")}</Text>
          </Popover.Dropdown>
        </Popover>
      </Group>
      <Select
        id={inputId}
        allowDeselect={false}
        data={accountTrackingMethodOptions.map(({ value }) => ({
          value,
          label: getAccountTrackingMethodLabel(value, t),
        }))}
        {...props}
      />
    </Stack>
  );
}
