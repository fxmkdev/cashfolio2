import { appendFile, writeFile } from "node:fs/promises";
import { today } from "./household";
import type { Sample } from "./measure";

type Run = {
  repeat: number;
  years: number;
  accounts: number;
  transactions: number;
  bookings: number;
  samples: Sample[];
};

function median(values: number[]) {
  if (values.length !== 3 || !values.every(Number.isFinite))
    throw new Error("Expected three valid measurements.");
  return Math.round(values.toSorted((a, b) => a - b)[1]);
}

export async function report(
  path: string,
  runs: Run[],
  providerRequests: number,
) {
  const samples = runs.flatMap((run) => run.samples);
  const lines = [
    "## History benchmark",
    "",
    "Median milliseconds over three visits per scenario. Each sequence uses a fresh household with seeded daily prices. Return measures in-app navigation from Transactions. Other visits start at document navigation. No provider requests.",
    "",
    "| Book | View | Visit | First chart (ms) | Complete (ms) | Initial / total points | Batches | Validations | Hits | Misses | Uncacheable |",
    "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const years of [3, 12]) {
    for (const mode of ["month", "year"]) {
      for (const scenario of ["cold", "warm", "return", "post-edit"]) {
        const visits = samples.filter(
          (row) =>
            row.years === years &&
            row.mode === mode &&
            row.scenario === scenario,
        );
        const first = median(visits.map((row) => row.firstChartMs));
        const complete = median(visits.map((row) => row.completeMs));
        const counts = visits.map(({ initial, total, batches, validations }) =>
          [
            `${initial} / ${total}`,
            batches.length,
            validations,
            ...(["hits", "misses", "uncacheablePoints"] as const).map((key) =>
              batches.reduce((n, batch) => n + batch[key], 0),
            ),
          ].join(" | "),
        );
        if (new Set(counts).size !== 1)
          throw new Error("Inconsistent work between equivalent visits.");
        lines.push(
          `| ${years}y | ${mode} | ${scenario} | ${first} | ${complete} | ${counts[0]} |`,
        );
      }
    }
  }
  const summary = lines.join("\n") + "\n";
  await writeFile(
    path,
    JSON.stringify({ asOf: today, providerRequests, runs }, null, 2),
  );
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
}
