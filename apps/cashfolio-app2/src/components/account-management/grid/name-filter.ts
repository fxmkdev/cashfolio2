import type { TextMatcherParams } from "ag-grid-enterprise";

// AG Grid lowercases the visible value and query. Format aliases the same way.
export function matchesAccountName({
  data,
  value,
  filterOption,
  filterText,
}: Pick<TextMatcherParams, "filterOption" | "filterText"> & {
  value: string | null;
  data?: { searchNames?: string[] };
}) {
  if (filterText == null || value == null) return false;
  const names = [value, ...(data?.searchNames ?? [])];
  const matches = names.some((name) => {
    const text = name.toLowerCase();
    switch (filterOption) {
      case "equals":
      case "notEqual":
        return text === filterText;
      case "contains":
      case "notContains":
        return text.includes(filterText);
      case "startsWith":
        return text.startsWith(filterText);
      case "endsWith":
        return text.endsWith(filterText);
      default:
        return false;
    }
  });
  return filterOption === "notEqual" || filterOption === "notContains"
    ? !matches
    : matches;
}
