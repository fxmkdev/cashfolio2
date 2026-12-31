import { addUtcDays } from "../../../shared/date";
import {
  getPeriodEndExclusive,
  getEffectivePeriodStart,
  resolvePeriodSelection,
} from "../period-selection";

export function resolveSelections(
  periods: string[],
  accountBookStartDate: Date,
  comparisonEnd?: Date,
  now = new Date(),
) {
  const selections = periods.map((periodValue) => {
    const selection = resolvePeriodSelection({
      periodValue,
      now,
      firstBookingDate: accountBookStartDate,
    });
    if (comparisonEnd) {
      if (
        selection.multiYear ||
        periods.length !== 1 ||
        comparisonEnd < selection.from ||
        comparisonEnd > selection.to
      )
        throw new Error("Invalid comparison cutoff.");
      selection.to = comparisonEnd;
    }
    const bounds = { ...selection, minPeriodDate: accountBookStartDate };
    return {
      ...bounds,
      queryEndExclusive: getPeriodEndExclusive(selection.to),
      initialHoldingDate: addUtcDays(getEffectivePeriodStart(bounds), -1),
      isBeforeAccountBookStart:
        selection.multiYear?.yearCount === 0 ||
        selection.to < selection.from ||
        selection.to < accountBookStartDate,
    };
  });
  for (let i = 1; i < selections.length; i++) {
    if (
      selections[i].from.getTime() !==
      selections[i - 1].queryEndExclusive.getTime()
    )
      throw new Error("Expected adjacent reporting periods.");
  }

  return selections;
}
