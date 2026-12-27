import type { Reporter } from "@playwright/test/reporter";
import { assignShards } from "./assign";
import durations from "./durations.json" with { type: "json" };

export default class ShardReporter implements Reporter {
  preprocess: NonNullable<Reporter["preprocess"]> = async ({
    config,
    suite,
    testRun,
  }) => {
    if (!config.shard) return;

    const { current, total } = config.shard;
    testRun.skipSharding();
    for (const project of suite.suites) {
      // Snapshot before exclude() detaches file suites from the project.
      const files = project.suites.map((file) => ({
        file,
        path: file.title.replaceAll("\\", "/"),
      }));
      const assignments = assignShards(
        files.map(({ path }) => path),
        durations,
        total,
      );
      for (const { file, path } of files) {
        if (assignments.get(path) !== current) testRun.exclude(file);
      }
    }
  };
}
