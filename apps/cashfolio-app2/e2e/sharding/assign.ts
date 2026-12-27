export function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

// Model CI's two workers even during local --list runs. Playwright normally
// dispatches files in path order, so a long file near the end can leave one
// worker idle even when shards have equal total work.
function finishTime(files: string[], cost: (file: string) => number): number {
  let first = 0;
  let second = 0;
  for (const file of files.toSorted()) {
    if (first <= second) first += cost(file);
    else second += cost(file);
  }
  return Math.max(first, second);
}

export function assignShards(
  files: string[],
  durations: Record<string, number>,
  total: number,
): Map<string, number> {
  const known = Object.values(durations);
  const fallback = known.length ? median(known) : 1;
  const cost = (file: string) => durations[file] ?? fallback;
  const shards = Array.from({ length: total }, () => new Array<string>());
  const assignments = new Map<string, number>();

  // Stable sort preserves path order for ties, independent of discovery order.
  for (const file of files.toSorted().sort((a, b) => cost(b) - cost(a))) {
    const candidates = shards.map((shard, index) => ({
      index,
      count: shard.length,
      finish: finishTime([...shard, file], cost),
    }));
    const { index } = candidates.sort(
      (a, b) => a.finish - b.finish || a.count - b.count,
    )[0];
    shards[index].push(file);
    assignments.set(file, index + 1);
  }
  return assignments;
}
