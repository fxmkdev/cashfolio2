export function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Longest processing time first. Only discovery determines which files run.
export function assignShards(
  files: string[],
  durations: Record<string, number>,
  total: number,
): Map<string, number> {
  const known = Object.values(durations);
  const fallback = known.length ? median(known) : 1;
  const cost = (file: string) => durations[file] ?? fallback;
  const loads = Array<number>(total).fill(0);
  const assignments = new Map<string, number>();

  // Stable sort preserves path order for ties, independent of discovery order.
  for (const file of files.toSorted().sort((a, b) => cost(b) - cost(a))) {
    const index = loads.indexOf(Math.min(...loads));
    loads[index] += cost(file);
    assignments.set(file, index + 1);
  }
  return assignments;
}
