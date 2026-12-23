export type HistoryCacheVersions = {
  base: string;
  changes: { month: string; version: string }[];
};

const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

// Empty (including a structural reset) or inconsistent state uses the
// current book revision for every period. Never guess an older version.
export function readHistoryCacheVersions(
  value: unknown,
  revision: string,
): HistoryCacheVersions | undefined {
  if (
    !value ||
    typeof value !== "object" ||
    !("revision" in value) ||
    value.revision !== revision ||
    !("base" in value) ||
    typeof value.base !== "string" ||
    !uuid.test(value.base)
  )
    return;

  const changes: HistoryCacheVersions["changes"] = [];
  for (const [month, version] of Object.entries(value)) {
    if (month === "base" || month === "revision") continue;
    if (
      !monthPattern.test(month) ||
      typeof version !== "string" ||
      !uuid.test(version)
    )
      return;
    changes.push({ month, version });
  }
  changes.sort((a, b) => (a.month < b.month ? 1 : -1));
  return { base: value.base, changes };
}

export function historyPeriodGeneration(
  period: string,
  revision: string,
  versions?: HistoryCacheVersions,
) {
  if (!versions) return revision;
  const end = /^\d{4}$/.test(period) ? `${period}-12` : period;
  if (!monthPattern.test(end)) return revision;
  return (
    versions.changes.find(({ month }) => month <= end)?.version ?? versions.base
  );
}
