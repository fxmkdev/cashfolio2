import type { JSONReport, JSONReportSuite } from "@playwright/test/reporter";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { median } from "./assign.ts";

function duration(suite: JSONReportSuite): number {
  const tests = suite.specs.flatMap((spec) => spec.tests);
  const own = tests.reduce(
    (sum, test) => sum + (test.results[0]?.duration ?? 0),
    0,
  );
  return (suite.suites ?? []).reduce(
    (sum, child) => sum + duration(child),
    own,
  );
}

const samples = new Map<string, number[]>();
for (const path of process.argv.slice(2)) {
  const report: JSONReport = JSON.parse(readFileSync(path, "utf8"));
  if (report.errors.length || report.stats.unexpected) {
    throw new Error(`Expected a successful Playwright report: ${path}`);
  }
  for (const suite of report.suites) {
    if (!existsSync(resolve(import.meta.dirname, "../tests", suite.file)))
      continue;
    const ms = duration(suite);
    if (ms > 0) {
      const values = samples.get(suite.file) ?? [];
      values.push(ms);
      samples.set(suite.file, values);
    }
  }
}

if (!samples.size)
  throw new Error("Pass results.json files from successful E2E runs.");
const durations = Object.fromEntries(
  [...samples.keys()]
    .sort()
    .map((file) => [file, Math.round(median(samples.get(file)!))]),
);
writeFileSync(
  new URL("./durations.json", import.meta.url),
  JSON.stringify(durations, null, 2) + "\n",
);
