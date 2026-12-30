import { appendFileSync } from "node:fs";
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

const actions = `https://api.github.com/repos/${repository}/actions`;

async function deliveredAlert(
  id: unknown,
  token: string,
  request: ReturnType<typeof api>,
) {
  if (!Number.isSafeInteger(id)) throw new Error("Invalid monitor run ID.");
  const url = new URL(`${actions}/runs/${id}/jobs`);
  const jobs = array(record(await request(url, token)).jobs);
  return jobs.some((job) =>
    array(record(job).steps ?? []).some((value) => {
      const step = record(value);
      return (
        step.name === "Report blocked PR-close cleanup" &&
        step.conclusion === "failure"
      );
    }),
  );
}

async function scanStart(token: string, request: ReturnType<typeof api>) {
  const monitor = `${actions}/workflows/monitor-preview-cleanup.yml`;
  // Ignore interrupted scans and manual checks. An intentional alert also
  // completes a scan, even though it makes the workflow fail.
  const previous = new URL(
    `${monitor}/runs?event=schedule&status=completed&per_page=100`,
  );
  for (let page = 1; ; page++) {
    previous.searchParams.set("page", String(page));
    const runs = array(record(await request(previous, token)).workflow_runs);
    for (const value of runs) {
      const run = record(value);
      const conclusion = text(run.conclusion);
      if (
        conclusion === "success" ||
        (conclusion === "failure" &&
          (await deliveredAlert(run.id, token, request)))
      )
        return text(run.created_at);
    }
    if (runs.length < 100)
      return text(record(await request(new URL(monitor), token)).created_at);
  }
}

export async function checkStartup(token: string, request = api()) {
  // Filter failures on GitHub before limiting results. A later successful
  // close in the same interval must not mask a blocked one.
  const url = new URL(
    `${actions}/workflows/cleanup-preview.yml/runs?event=pull_request_target&status=startup_failure&per_page=1`,
  );
  url.searchParams.set(
    "created",
    `>=${new Date(await scanStart(token, request)).toISOString()}`,
  );
  const runs = array(record(await request(url, token)).workflow_runs);
  if (!runs.length) return;
  const run = record(runs[0]);
  if (
    run.conclusion !== "startup_failure" ||
    typeof run.id !== "number" ||
    !Number.isSafeInteger(run.id)
  )
    throw new Error("Invalid startup failure response.");
  return run.id;
}

if (import.meta.main) {
  try {
    if (process.argv[2] === "startup") {
      const blocked = await checkStartup(text(process.env.GITHUB_TOKEN));
      if (blocked !== undefined)
        appendFileSync(
          text(process.env.GITHUB_OUTPUT),
          `blocked_run_id=${blocked}\n`,
        );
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
