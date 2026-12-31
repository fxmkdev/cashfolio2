import { Temporal } from "../temporal";
import { fromUtcPlainDate, toUtcPlainDate } from "../temporal-adapters";

export const LIFETIME_PRESETS = ["all-time", "all-complete-years"] as const;
export type LifetimePreset = (typeof LIFETIME_PRESETS)[number];

export function lifetimePin(kind: LifetimePreset, from: string, to: string) {
  return `${kind}_${from}_${to}`;
}

export function parseLifetimePeriod(value: string) {
  const [kind, from, to] = value.split("_");
  if (
    (kind !== "all-time" && kind !== "all-complete-years") ||
    !/^\d{4}-\d\d-\d\d$/.test(from) ||
    !/^\d{4}-\d\d-\d\d$/.test(to) ||
    from < "0100-01-01" ||
    from > to ||
    lifetimePin(kind, from, to) !== value ||
    (kind === "all-complete-years" &&
      (!from.endsWith("-01-01") || !to.endsWith("-12-31")))
  )
    return null;
  try {
    Temporal.PlainDate.from(from);
    const end = Temporal.PlainDate.from(to);
    return {
      lifetime: kind,
      from,
      to,
      value,
      year: end.year,
      month: null,
      granularity: "multi-year" as const,
    } as const;
  } catch {
    return null;
  }
}

export function parseLifetimeRequest(value: string) {
  return value === "all-time" || value === "all-complete-years"
    ? ({ lifetime: value, value, year: null } as const)
    : parseLifetimePeriod(value);
}

export type LifetimeCoverage = {
  lifetime: LifetimePreset;
  pin: string;
  partialYears: boolean;
  requestedYears?: never;
  yearCount: number;
  monthCount: number;
};

export function resolveLifetimeRange(
  request: NonNullable<ReturnType<typeof parseLifetimeRequest>>,
  today: Date,
  bookStart?: Date | null,
) {
  const { lifetime } = request;
  const day = toUtcPlainDate(today);
  const opening = bookStart && toUtcPlainDate(bookStart);
  const complete = lifetime === "all-complete-years";
  const latest = complete ? day.with({ month: 1, day: 1 }) : day;
  let first = opening ?? latest;
  if (complete && first.dayOfYear !== 1)
    first = first.with({ month: 1, day: 1 }).add({ years: 1 });
  let end = latest;
  if (request.year !== null) {
    const pinned = Temporal.PlainDate.from(request.from);
    end = Temporal.PlainDate.from(request.to).add({ days: 1 });
    if (
      (opening && Temporal.PlainDate.compare(pinned, first) < 0) ||
      Temporal.PlainDate.compare(end, latest) > 0
    )
      throw new Error("Lifetime period outside book bounds.");
    first = pinned;
  }
  const empty = Temporal.PlainDate.compare(first, end) >= 0;
  if (empty) first = end;
  const last = end.subtract({ days: 1 });
  const multiYear: LifetimeCoverage = {
    lifetime,
    pin: empty ? "" : lifetimePin(lifetime, first.toString(), last.toString()),
    // History counts calendar years touched, even when averaging is unavailable.
    yearCount: empty ? 0 : last.year - first.year + 1,
    partialYears: first.dayOfYear !== 1 || end.dayOfYear !== 1,
    monthCount:
      first.day === 1 && end.day === 1
        ? first.until(end, { largestUnit: "months" }).months
        : 0,
  };
  return {
    year: last.year,
    multiYear,
    from: fromUtcPlainDate(first),
    toExclusive: fromUtcPlainDate(end),
  };
}

export function lifetimeLabel(from: Date, to: Date, locale: string) {
  return from > to
    ? ""
    : new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeZone: "UTC",
      }).formatRange(from, to);
}
