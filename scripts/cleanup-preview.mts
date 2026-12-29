import { appendFileSync } from "node:fs";
import { createPreviewClient } from "./preview-client.mts";
import {
  assertPreviewOpen,
  cleanupPreview,
  closedPreviewNumbers,
} from "./preview-lifecycle.mts";

function number(value: string | undefined) {
  if (value === undefined || value === "") return undefined;
  if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))
    throw new Error("Invalid PR number.");
  return Number(value);
}

export async function run(env: NodeJS.ProcessEnv, command: string | undefined) {
  const client = createPreviewClient(env);
  const pr = number(env.PREVIEW_PR_NUMBER);
  if (command === "assert-open") {
    if (pr === undefined)
      throw new Error("A PR number is required before preview provisioning.");
    await assertPreviewOpen(client, pr);
  } else if (command === "discover") {
    const numbers = await closedPreviewNumbers(client, pr);
    const output = JSON.stringify(numbers);
    console.log(`Closed preview PRs: ${output}`);
    if (env.GITHUB_OUTPUT)
      appendFileSync(env.GITHUB_OUTPUT, `pr_numbers=${output}\n`);
  } else if (command === "cleanup") {
    if (pr === undefined)
      throw new Error("A single PR is required for locked cleanup.");
    const { results, errors } = await cleanupPreview(
      client,
      pr,
      env.APPLY_CLEANUP === "true",
    );
    for (const result of results) console.log(JSON.stringify(result));
    if (errors.length)
      throw new AggregateError(
        errors,
        `${errors.length} preview resource cleanup operations failed.`,
      );
  } else {
    throw new Error("Expected discover, cleanup or assert-open.");
  }
}

if (import.meta.main) {
  try {
    await run(process.env, process.argv[2]);
  } catch (error) {
    // Never print provider response bodies, CLI output or credentials.
    console.error(
      error instanceof Error ? error.message : "Preview operation failed.",
    );
    process.exitCode = 1;
  }
}
