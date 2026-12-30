import {
  api,
  ApiError,
  array,
  neonBranches,
  record,
  text,
} from "./preview-api.mts";
import { previewNumber, repository } from "./preview-lifecycle.mts";

export async function diagnoseNeon(env: NodeJS.ProcessEnv, request = api()) {
  const parent = text(env.NEON_STAGING_BRANCH_ID);
  const target = text(env.NEON_BRANCH_NAME);
  const branches = await neonBranches(
    text(env.NEON_STAGING_PROJECT_ID),
    text(env.NEON_API_KEY),
    request,
  );
  const previews = branches.filter(
    (branch) =>
      previewNumber(text(branch.name), "neon") !== null &&
      branch.parent_id === parent,
  );
  const exists = branches.some((branch) => branch.name === target);
  const advice = exists
    ? "Check branch reuse and connection settings."
    : "Check the project branch limit and run Cleanup dynamic preview in dry-run mode to identify stale previews.";
  return `Neon provisioning failed. Project branches: ${branches.length}. Staging preview branches: ${previews.length}. Requested branch present: ${exists}. ${advice}`;
}

export async function checkStartup(token: string, request = api()) {
  const workflows = `https://api.github.com/repos/${repository}/actions/workflows`;
  const monitor = `${workflows}/monitor-preview-cleanup.yml`;
  // Use the previous schedule's creation time so delayed runs do not leave
  // gaps. Manual diagnostics must not advance the scheduled scan.
  const previous = new URL(
    `${monitor}/runs?event=schedule&status=completed&per_page=1`,
  );
  const [last] = array(record(await request(previous, token)).workflow_runs);
  const start =
    last === undefined
      ? record(await request(new URL(monitor), token))
      : record(last);

  // Filter failures on GitHub before limiting results. A later successful
  // close in the same interval must not mask a blocked one.
  const url = new URL(
    `${workflows}/cleanup-preview.yml/runs?event=pull_request_target&status=startup_failure&per_page=1`,
  );
  url.searchParams.set(
    "created",
    `>=${new Date(text(start.created_at)).toISOString()}`,
  );
  const runs = array(record(await request(url, token)).workflow_runs);
  if (!runs.length) return;
  const run = record(runs[0]);
  if (run.conclusion !== "startup_failure" || !Number.isSafeInteger(run.id))
    throw new Error("Invalid startup failure response.");
  throw new Error(
    `PR-close cleanup failed to start. Check the Actions event policy and annotations at https://github.com/${repository}/actions/runs/${run.id}`,
  );
}

if (import.meta.main) {
  try {
    if (process.argv[2] === "startup") {
      await checkStartup(text(process.env.GITHUB_TOKEN));
    } else if (process.argv[2] === "neon") {
      console.error(`::error::${await diagnoseNeon(process.env)}`);
    } else {
      throw new Error("Expected startup or neon.");
    }
  } catch (error) {
    // Do not include provider response bodies, identifiers or credentials.
    const message =
      error instanceof ApiError
        ? `Preview diagnostics request failed (HTTP ${error.status}).`
        : error instanceof Error && process.argv[2] === "startup"
          ? error.message
          : "Could not read the complete Neon branch inventory.";
    console.error(`::error::${message}`);
    process.exitCode = 1;
  }
}
