import assert from "node:assert/strict";
import { test } from "node:test";
import { checkStartup, diagnoseNeon } from "./preview-diagnostics.mts";

const env = {
  NEON_API_KEY: "secret-token",
  NEON_STAGING_PROJECT_ID: "private-project",
  NEON_STAGING_BRANCH_ID: "private-parent",
  NEON_BRANCH_NAME: "pr-42-private-cashfolio-app2",
};

test("Neon diagnostics count all pages and distinguish staging previews without logging identifiers", async () => {
  const result = await diagnoseNeon(env, async (url, token, method) => {
    assert.equal(method ?? "GET", "GET");
    assert.equal(token, env.NEON_API_KEY);
    return url.searchParams.has("cursor")
      ? {
          branches: [
            {
              name: env.NEON_BRANCH_NAME,
              parent_id: env.NEON_STAGING_BRANCH_ID,
            },
          ],
        }
      : {
          branches: [
            { name: "private-staging" },
            { name: "pr-7-cashfolio-app2", parent_id: "another-parent" },
          ],
          pagination: { next: "private-page" },
        };
  });
  assert.match(result, /Project branches: 3\. Staging preview branches: 1\./);
  assert.match(result, /Requested branch present: true/);
  assert.doesNotMatch(result, /private|secret/);
});

test("a missing branch suggests checking capacity without asserting a quota error", async () => {
  const result = await diagnoseNeon(env, async () => ({ branches: [] }));
  assert.match(
    result,
    /Requested branch present: false\. Check the project branch limit/,
  );
});

test("an interrupted scan and a later successful close cannot hide a blocked close", async () => {
  const blocked = await checkStartup("token", async (url) => {
    if (url.pathname.endsWith("/monitor-preview-cleanup.yml/runs")) {
      assert.equal(url.searchParams.get("event"), "schedule");
      assert.equal(url.searchParams.get("status"), "completed");
      return {
        workflow_runs: [
          {
            id: 4,
            conclusion: "cancelled",
            created_at: "2026-12-30T11:43:00Z",
          },
          { id: 3, conclusion: "failure", created_at: "2026-12-30T10:43:00Z" },
          { id: 2, conclusion: "success", created_at: "2026-12-30T09:43:00Z" },
        ],
      };
    }
    if (url.pathname.endsWith("/runs/3/jobs"))
      return {
        jobs: [
          {
            steps: [
              { name: "Scan PR-close cleanup history", conclusion: "failure" },
              {
                name: "Report blocked PR-close cleanup",
                conclusion: "skipped",
              },
            ],
          },
        ],
      };
    assert.ok(url.pathname.endsWith("/cleanup-preview.yml/runs"));
    assert.equal(url.searchParams.get("event"), "pull_request_target");
    assert.equal(url.searchParams.get("status"), "startup_failure");
    assert.equal(url.searchParams.get("created"), ">=2026-12-30T09:43:00.000Z");
    assert.equal(url.searchParams.get("per_page"), "1");
    return { workflow_runs: [{ id: 123, conclusion: "startup_failure" }] };
  });
  assert.equal(blocked, 123);
});

test("the reporting step advances the scan window even though it failed the workflow", async () => {
  const blocked = await checkStartup("token", async (url) => {
    if (url.pathname.endsWith("/monitor-preview-cleanup.yml/runs"))
      return {
        workflow_runs: [
          { id: 3, conclusion: "failure", created_at: "2026-12-30T10:43:00Z" },
          { id: 2, conclusion: "success", created_at: "2026-12-30T09:43:00Z" },
        ],
      };
    if (url.pathname.endsWith("/runs/3/jobs"))
      return {
        jobs: [
          {
            steps: [
              { name: "Scan PR-close cleanup history", conclusion: "success" },
              {
                name: "Report blocked PR-close cleanup",
                conclusion: "failure",
              },
            ],
          },
        ],
      };
    assert.equal(url.searchParams.get("created"), ">=2026-12-30T10:43:00.000Z");
    return { workflow_runs: [] };
  });
  assert.equal(blocked, undefined);
});

test("first scan starts at monitor creation and ignores historical blocked runs", async () => {
  const urls: URL[] = [];
  await checkStartup("token", async (url) => {
    urls.push(url);
    if (url.pathname.endsWith("/monitor-preview-cleanup.yml"))
      return { created_at: "2026-12-30T10:00:00+01:00" };
    return { workflow_runs: [] };
  });
  assert.equal(urls.length, 3);
  assert.equal(
    urls[2].searchParams.get("created"),
    ">=2026-12-30T09:00:00.000Z",
  );
});

test("an incomplete monitor history fails visibly instead of skipping the interval", async () => {
  await assert.rejects(
    checkStartup("token", async () => ({ workflow_runs: [{}] })),
    /Missing API identifier/,
  );
});
