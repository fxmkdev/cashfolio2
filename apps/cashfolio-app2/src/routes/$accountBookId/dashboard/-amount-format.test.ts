import { expect, it } from "vitest";
import { reportAmount } from "./-amount-format";

const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
it.each([
  [0, "$0", "$0", "$0"],
  [-0, "$0", "$0", "$0"],
  [-0.23, "-<$1", "-<$1", "-<$1"],
  [0.99, "<$1", "<$1", "<$1"],
  [9999.49, "$9,999", "$9,999", "$9,999"],
  [10000, "$10,000", "$10,000", "$10K"],
  [12345.67, "$12,346", "$12,346", "$12.3K"],
  [99999.99, "$100,000", "$100,000", "$100K"],
  [-100000, "-$100,000", "-$100K", "-$100K"],
  [123456.78, "$123,457", "$123K", "$123K"],
  [999500, "$999,500", "$1M", "$1M"],
  [1283729.45, "$1,283,729", "$1.28M", "$1.28M"],
] as const)("formats %s by where it appears", (amount, table, card, chart) => {
  expect(reportAmount(usd, amount)).toBe(table);
  expect(reportAmount(usd, amount, "card")).toBe(card);
  expect(reportAmount(usd, amount, "chart")).toBe(chart);
});

it("uses the unrounded average for both rounding and abbreviation", () => {
  expect(reportAmount(usd, 2.99, "card", 2)).toBe("$1");
  expect(reportAmount(usd, 123456, "card", 2)).toBe("$61,728");
  expect(reportAmount(usd, 0.01, "card", 12)).toBe("<$1");
});

it("keeps all whole digits where a locale has no short scale name", () => {
  const euro = new Intl.NumberFormat("de-DE", {
    style: "currency",
    currency: "EUR",
  });
  expect(reportAmount(euro, 123456.78, "card")).toBe("123.457 €");
  expect(reportAmount(euro, 1283729.45, "card")).toBe("1,28 Mio. €");
  const yen = new Intl.NumberFormat("ja-JP", {
    style: "currency",
    currency: "JPY",
  });
  expect(reportAmount(yen, 123456, "card")).toBe("￥12.3万");
});

it("keeps signs on changes without rounding a nonzero change to zero", () => {
  const signed = new Intl.NumberFormat("en-US", { signDisplay: "exceptZero" });
  expect(reportAmount(signed, 0.02)).toBe("+<1");
  expect(reportAmount(signed, -0.5)).toBe("-<1");
  expect(reportAmount(signed, 0)).toBe("0");
});

it("puts the bound after a currency-prefixed sign in Swiss locales", () => {
  for (const locale of ["de-CH", "en-CH", "it-CH"]) {
    const chf = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "CHF",
    });
    expect(reportAmount(chf, -0.25)).toBe("CHF-<1");
  }
});

it("uses the currency precision when inspecting an average", () => {
  const kwd = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "KWD",
  });
  const yen = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "JPY",
  });
  expect(reportAmount(kwd, 2.99, "standard", 2)).toBe(kwd.format(1.495));
  expect(reportAmount(yen, 299, "standard", 200)).toBe(yen.format(1));
  expect(reportAmount(usd, 2.97, "standard", 2)).toBe("$1.48");
});
