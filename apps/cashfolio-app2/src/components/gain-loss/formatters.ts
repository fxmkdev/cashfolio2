import type { TFunction } from "i18next";
import { formatUtcDateForLocale } from "@/shared/date";
import {
  createDisplayNumberFormatter,
  getCurrencyDecimals,
} from "@/shared/units/unit-format";
import { DEFAULT_USER_LOCALE } from "@/user-locale";
export { getGridUserLocale } from "@/components/grid/grid-locale";
import type { EventSide, RealizedEventRow } from "./types";

export function buildCurrencyFormatter(currency: string, locale: string) {
  return createDisplayNumberFormatter({
    locale,
    style: "currency",
    currency,
    decimals: getCurrencyDecimals(currency),
  });
}

export function formatDescription(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "—";
}

export function toEventSide(event: RealizedEventRow): EventSide {
  if (event.pricing.source === "transferBasis") return "transfer";
  if (event.quantity > 0) {
    return "buy";
  }
  if (event.quantity < 0) {
    return "sell";
  }
  return "flat";
}

export function formatDateLabel(value: string, locale = DEFAULT_USER_LOCALE) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    return "—";
  }
  return formatUtcDateForLocale(date, locale);
}

export function getLedgerActionTooltipLabel(
  args: {
    canOpenLedger: boolean;
    isVirtualTarget: boolean;
  },
  t: TFunction<string>,
) {
  if (args.canOpenLedger) {
    return t("reports:openInLedger");
  }
  if (args.isVirtualTarget) {
    return t("reports:virtualLedger");
  }
  return t("reports:noTransaction");
}
