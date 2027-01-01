import { moneyDivide, moneyRound2, toMoneyNumber } from "@/shared/money";

export type AmountContext = "standard" | "table" | "card" | "chart";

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
  // The period model rounds averages to cents. Preserve its half-even
  // rounding for cents, but let other currencies use their own display digits.
  let amount = value;
  if (divisor !== 1) {
    const average = moneyDivide(value, divisor);
    const roundToCents =
      context === "standard" &&
      standard.resolvedOptions().maximumFractionDigits === 2;
    amount = toMoneyNumber(roundToCents ? moneyRound2(average) : average) || 0;
  }
  if (context === "standard") return standard.format(amount);
  let format = formats.get(standard);
  if (!format) {
    format = createFormats(standard);
    formats.set(standard, format);
  }
  const magnitude = Math.abs(amount);
  if (magnitude > 0 && magnitude < 1) {
    // Swiss formats place the sign after the currency, e.g. CHF-1.
    const parts = format.whole.formatToParts(Math.sign(amount));
    const sign = parts.find(
      (part) => part.type === "minusSign" || part.type === "plusSign",
    );
    if (sign) sign.value += "<";
    return (sign ? "" : "<") + parts.map((part) => part.value).join("");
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
