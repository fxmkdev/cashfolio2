import { moneyDivide, toMoneyNumber } from "@/shared/money";

export type AmountContext = "table" | "card" | "chart";

const formats = new WeakMap<
  Intl.NumberFormat,
  ReturnType<typeof createFormats>
>();

function createFormats(standard: Intl.NumberFormat) {
  const { locale, style, currency, signDisplay } = standard.resolvedOptions();
  const options = { style, currency, signDisplay };
  const whole = new Intl.NumberFormat(locale, {
    ...options,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  const compact = new Intl.NumberFormat(locale, {
    ...options,
    notation: "compact",
    maximumSignificantDigits: 3,
  });
  return { whole, compact };
}

export function reportAmount(
  standard: Intl.NumberFormat,
  value: number,
  context: AmountContext = "table",
  divisor = 1,
) {
  let format = formats.get(standard);
  if (!format) {
    format = createFormats(standard);
    formats.set(standard, format);
  }
  const amount =
    divisor === 1 ? value : toMoneyNumber(moneyDivide(value, divisor));
  const magnitude = Math.abs(amount);
  if (magnitude > 0 && magnitude < 1) {
    const unit = format.whole.format(Math.sign(amount));
    return unit.replace(/^([+−-]?)/, "$1<");
  }
  if (
    (context === "card" && magnitude >= 100_000) ||
    (context === "chart" && magnitude >= 10_000)
  ) {
    const parts = format.compact.formatToParts(amount);
    // Some locales write thousands in full. Never lose digits without a suffix.
    if (parts.some((part) => part.type === "compact"))
      return parts.map((part) => part.value).join("");
  }
  return format.whole.format(amount || 0);
}
