import { useTranslation } from "react-i18next";
import {
  ActionIcon,
  Group,
  Popover,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { IconInfoCircle } from "@tabler/icons-react";
import {
  createContext,
  useContext,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import type { CustomInnerHeaderGroupProps } from "ag-grid-react";
import { formatUtcDateForLocale } from "@/shared/date";
import { useUserLocale } from "@/user-locale-context";
import type { AccountGainLossSummaries } from "@/shared/accounts/account-gain-loss";
import type { AccountsGridRow } from "../grid/rows";

const GainLossDetailsTargetContext = createContext<
  { targetRef: Ref<HTMLButtonElement>; toggle: () => void } | undefined
>(undefined);

type DetailsContentProps = {
  data?: Pick<AccountGainLossSummaries, "startDate" | "asOfDate">;
  loading: boolean;
  startDate?: string;
  asOfDate?: string;
};
function GainLossDetailsContent({
  data,
  loading,
  startDate,
  asOfDate,
}: DetailsContentProps) {
  const { t } = useTranslation("reports");

  return (
    <Stack gap="xs">
      <Text size="sm">
        {data
          ? t("reports:dates", { start: startDate, end: asOfDate })
          : loading
            ? t("reports:loadingDates")
            : t("reports:datesUnavailable")}
      </Text>
      <Text size="sm">{t("reports:calculationHelp")}</Text>
      <Text size="sm">{t("reports:totalsHelp")}</Text>
    </Stack>
  );
}

type GainLossDetailsProps = Pick<DetailsContentProps, "data" | "loading"> & {
  children: ReactNode;
};
type DetailsDropdownProps = DetailsContentProps & {
  targetRef: RefObject<HTMLButtonElement | null>;
  onClose: () => void;
};
function GainLossDetailsDropdown({
  targetRef,
  onClose,
  ...content
}: DetailsDropdownProps) {
  const { t } = useTranslation("reports");

  return (
    <Popover.Dropdown
      aria-label={t("reports:gainLossDetails")}
      aria-labelledby={undefined}
      maw="calc(100vw - 24px)"
      onKeyDownCapture={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
        // Grid updates can replace the trigger while the dialog is open.
        targetRef.current?.focus({ preventScroll: true });
      }}
    >
      <GainLossDetailsContent {...content} />
    </Popover.Dropdown>
  );
}
export function AccountGainLossDetails({
  data,
  loading,
  children,
}: GainLossDetailsProps) {
  const locale = useUserLocale();
  const targetRef = useRef<HTMLButtonElement>(null);
  const [opened, setOpened] = useState(false);
  const startDate = data
    ? formatUtcDateForLocale(new Date(data.startDate), locale)
    : undefined;
  const asOfDate = data
    ? formatUtcDateForLocale(new Date(data.asOfDate), locale)
    : undefined;

  return (
    <GainLossDetailsTargetContext.Provider
      value={{ targetRef, toggle: () => setOpened((value) => !value) }}
    >
      {/* Keep the popup visible while AG Grid replaces its trigger. */}
      <Popover
        opened={opened}
        onChange={setOpened}
        width={340}
        position="bottom-end"
        withArrow
        shadow="md"
        withinPortal
        trapFocus
        returnFocus={false}
        closeOnEscape={false}
        hideDetached={false}
        middlewares={{ flip: true, shift: { padding: 12 } }}
      >
        {children}
        <GainLossDetailsDropdown
          data={data}
          loading={loading}
          startDate={startDate}
          asOfDate={asOfDate}
          targetRef={targetRef}
          onClose={() => setOpened(false)}
        />
      </Popover>
    </GainLossDetailsTargetContext.Provider>
  );
}

export function AccountGainLossHeader({
  displayName,
}: CustomInnerHeaderGroupProps<AccountsGridRow>) {
  const { t } = useTranslation("reports");

  const details = useContext(GainLossDetailsTargetContext);
  return (
    <Group gap={4} wrap="nowrap" miw={0}>
      <Text size="sm" truncate>
        {displayName}
      </Text>
      <Popover.Target ref={details?.targetRef}>
        <Tooltip label={t("reports:showGainLoss")}>
          <ActionIcon
            aria-label={t("reports:showGainLoss")}
            size="sm"
            variant="subtle"
            onClick={details?.toggle}
            onPointerDown={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <IconInfoCircle size={16} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
    </Group>
  );
}
