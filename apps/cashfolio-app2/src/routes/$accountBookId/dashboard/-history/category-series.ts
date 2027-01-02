import type { HistoryScopeOption } from "@/shared/reporting/history-scope";
import type { PeriodHistoryPoint } from "@/server/period-history";
import { toMoney, moneyRound2 } from "@/shared/money";
import type { ConversionIssue } from "@/shared/reporting/period-display";

type Child = NonNullable<PeriodHistoryPoint["children"]>[number];
type Value = { amount: number; issue?: ConversionIssue };
export type CategorySeries = {
  key: string;
  slot: number;
  option?: HistoryScopeOption;
  members: HistoryScopeOption[];
};
export type CategoryModel = {
  series: CategorySeries[];
  rows: Map<string, Record<string, Value>>;
};

function combine(children: Child[]): Value {
  let sum = toMoney(0);
  let missing = false,
    known = false;
  for (const child of children) {
    if (child.issue) missing = true;
    if (child.issue !== "unavailable") {
      known = true;
      sum = sum.plus(child.amount);
    }
  }
  return {
    amount: moneyRound2(sum).toNumber(),
    issue: missing ? (known ? "partial" : "unavailable") : undefined,
  };
}

function rankChildren(points: PeriodHistoryPoint[]) {
  const totals = new Map<
    string,
    {
      option: HistoryScopeOption;
      sum: ReturnType<typeof toMoney>;
      known: boolean;
    }
  >();
  for (const point of points) {
    for (const { option, amount, issue } of point.children ?? []) {
      const item = totals.get(option.value) ?? {
        option,
        sum: toMoney(0),
        known: false,
      };
      if (issue !== "unavailable") {
        item.sum = item.sum.plus(amount);
        item.known = true;
      }
      totals.set(option.value, item);
    }
  }
  const ranked = Array.from(totals.values())
    .sort(
      (a, b) =>
        Number(b.known) - Number(a.known) ||
        b.sum.cmp(a.sum) ||
        a.option.value.localeCompare(b.option.value, "en"),
    )
    .map((item) => item.option);
  return ranked;
}

function assignColors(
  ranked: HistoryScopeOption[],
  previous: CategorySeries[],
) {
  const leaders = ranked.slice(0, 4);
  const retained = new Map(
    previous
      .filter((s) => leaders.some((o) => o.value === s.option?.value))
      .map((s) => [s.option?.value, s.slot]),
  );
  const available = [0, 1, 2, 3].filter(
    (i) => !Array.from(retained.values()).includes(i),
  );
  const series: CategorySeries[] = leaders.map((option, i) => ({
    key: "child" + i,
    slot: retained.get(option.value) ?? available.shift()!,
    option,
    members: [option],
  }));
  if (ranked.length > 4)
    series.push({ key: "remaining", slot: 4, members: ranked.slice(4) });
  return series;
}

export function categoryModel(
  points: PeriodHistoryPoint[],
  previous: CategorySeries[] = [],
): CategoryModel {
  const ranked = rankChildren(points);
  const series = assignColors(ranked, previous);
  const rows = new Map<string, Record<string, Value>>();
  // Keep Other sparse even when a long timeline spans many retired categories.
  const leadingIds = new Set(series.map(({ option }) => option?.value));
  for (const point of points) {
    const values: Record<string, Value> = {};
    const remaining: Child[] = [];
    for (const child of point.children ?? []) {
      values[child.option.value] = combine([child]);
      if (!leadingIds.has(child.option.value)) remaining.push(child);
    }
    for (const { option, key } of series) {
      values[key] = option
        ? (values[option.value] ?? { amount: 0 })
        : combine(remaining);
    }
    rows.set(point.periodValue, values);
  }
  return { series, rows };
}
