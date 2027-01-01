import { Tooltip, UnstyledButton } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import type { ColDef, ICellRendererParams } from "ag-grid-enterprise";
import { reportAmount } from "./-amount-format";

export function useAmountTooltip(cell?: HTMLElement) {
  const [trigger, setTrigger] = useState<"hover" | "focus" | "tap" | null>(
    null,
  );
  useEffect(() => {
    if (trigger !== "tap") return;
    const timer = window.setTimeout(() => setTrigger(null), 3000);
    return () => window.clearTimeout(timer);
  }, [trigger]);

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
    opened: trigger !== null,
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
  hide?: (row: T) => boolean,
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
      eGridCell,
      valueFormatted,
    }: ICellRendererParams<T, number>) =>
      value == null || !valueFormatted ? (
        (valueFormatted ?? "—")
      ) : (
        <AmountButton cell={eGridCell} detail={format.format(value)}>
          {valueFormatted}
        </AmountButton>
      ),
  };
}
