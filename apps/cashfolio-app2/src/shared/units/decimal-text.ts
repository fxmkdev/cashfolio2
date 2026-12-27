// Validate grouping before removing separators. Otherwise a decimal point
// in the wrong locale can silently multiply an amount by a power of ten.
export function normalizeUnsignedDecimalText(
  text: string,
  format: {
    decimalSeparator: string;
    thousandSeparator?: string;
    thousandsGroupStyle?: "thousand" | "lakh";
  },
): string | null {
  const { decimalSeparator, thousandSeparator, thousandsGroupStyle } = format;
  const [integer, fraction, extra] = text.split(decimalSeparator);
  if (
    extra !== undefined ||
    (fraction !== undefined && !/^\d+$/.test(fraction))
  )
    return null;

  const groups = thousandSeparator
    ? integer.split(thousandSeparator)
    : [integer];
  if (groups.length === 1) {
    if (!/^\d+$/.test(integer)) return null;
  } else {
    const width = thousandsGroupStyle === "lakh" ? 2 : 3;
    if (!/^[1-9]\d*$/.test(groups[0]) || groups[0].length > width) return null;
    for (let i = 1; i < groups.length; i++) {
      const size = i === groups.length - 1 ? 3 : width;
      if (groups[i].length !== size || !/^\d+$/.test(groups[i])) return null;
    }
  }
  return groups.join("") + (fraction === undefined ? "" : `.${fraction}`);
}
