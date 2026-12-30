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

test("a blocked PR-close trigger raises an alert with the failed run URL", async () => {
  await assert.rejects(
    checkStartup("token", async (url) => {
      assert.equal(url.searchParams.get("event"), "pull_request_target");
      assert.equal(url.searchParams.get("status"), "completed");
      assert.equal(url.searchParams.get("per_page"), "1");
      return { workflow_runs: [{ id: 123, conclusion: "startup_failure" }] };
    }),
    /Actions event policy.*actions\/runs\/123/,
  );
});

test("no prior close, success and normal job failures do not raise startup alerts", async () => {
  for (const conclusion of [undefined, "success", "failure", "skipped"]) {
    await checkStartup("token", async () => ({
      workflow_runs: conclusion ? [{ id: 1, conclusion }] : [],
    }));
  }
});
