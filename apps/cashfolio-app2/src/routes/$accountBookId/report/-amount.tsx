import { Tooltip, UnstyledButton } from "@mantine/core";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import { reportAmount } from "./-amount-format";

// Let a containing dialog defer its Escape shortcut until all tooltips close.
export const AmountTooltipContext = createContext<
  ((delta: number) => void) | undefined
>(undefined);

export function useAmountTooltip(cell?: HTMLElement) {
  const [trigger, setTrigger] = useState<"hover" | "focus" | "tap" | null>(
    null,
  );
  useEffect(() => {
    if (trigger !== "tap") return;
    const timer = window.setTimeout(() => setTrigger(null), 3000);
    return () => window.clearTimeout(timer);
  }, [trigger]);

  const onCountChange = useContext(AmountTooltipContext);
  const opened = trigger !== null;
  useEffect(() => {
    if (!opened || !onCountChange) return;
    onCountChange(1);
    return () => onCountChange(-1);
  }, [opened, onCountChange]);

  // A hover tooltip can be open while keyboard focus is elsewhere.
  useEffect(() => {
    if (!trigger) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTrigger(null);
    };
    document.addEventListener("keydown", dismiss, true);
    return () => document.removeEventListener("keydown", dismiss, true);
  }, [trigger]);

  // AG Grid moves keyboard focus between the cells themselves.
  useEffect(() => {
    if (!cell) return;
    const show = () => setTrigger("focus");
    const hide = () => setTrigger(null);
    cell.addEventListener("focus", show);
    cell.addEventListener("blur", hide);
    return () => {
      cell.removeEventListener("focus", show);
      cell.removeEventListener("blur", hide);
    };
  }, [cell]);

  return {
    opened,
    events: {
      onFocus: () => setTrigger("focus"),
      onBlur: () => setTrigger(null),
      onClick: () => setTrigger("tap"),
      onMouseEnter: () => setTrigger("hover"),
      onMouseLeave: () => setTrigger(null),
    },
  };
}

export function AmountButton({
  cell,
  detail,
  label,
  children,
}: {
  cell?: HTMLElement;
  detail: string;
  label?: string;
  children: ReactNode;
}) {
  const { opened, events } = useAmountTooltip(cell);
  return (
    <Tooltip label={detail} opened={opened} multiline maw={320}>
      <UnstyledButton
        {...events}
        aria-label={label ?? detail}
        fz="inherit"
        fw="inherit"
        c="inherit"
        ta="inherit"
      >
        {children}
      </UnstyledButton>
    </Tooltip>
  );
}

export function RoundedAmount({
  format,
  value,
}: {
  format: Intl.NumberFormat;
  value: number | null;
}) {
  return value === null ? (
    "—"
  ) : (
    <AmountButton detail={format.format(value)}>
      {reportAmount(format, value)}
    </AmountButton>
  );
}

export function amountColumn<T>(
  format: Intl.NumberFormat,
  {
    hide,
    detail,
  }: {
    hide?: (row: T) => boolean;
    detail?: (row: T, value: number) => string | undefined;
  } = {},
): Pick<ColDef<T, number>, "valueFormatter" | "cellRenderer"> {
  return {
    valueFormatter: ({ value, data }) =>
      data && hide?.(data)
        ? ""
        : value == null
          ? "—"
          : reportAmount(format, value),
    cellRenderer: ({
      value,
      data,
      eGridCell,
      valueFormatted,
    }: ICellRendererParams<T, number>) =>
      value == null || !valueFormatted ? (
        (valueFormatted ?? "—")
      ) : (
        <AmountButton
          cell={eGridCell}
          detail={(data && detail?.(data, value)) ?? format.format(value)}
        >
          {valueFormatted}
        </AmountButton>
      ),
  };
}
