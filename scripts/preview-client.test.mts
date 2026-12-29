import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "./preview-api.mts";
import { createPreviewClient } from "./preview-client.mts";
import { repository, type PreviewResource } from "./preview-lifecycle.mts";

const env = {
  GITHUB_REPOSITORY: repository,
  GITHUB_TOKEN: "github",
  NEON_API_KEY: "neon",
  NEON_STAGING_PROJECT_ID: "project",
  NEON_STAGING_BRANCH_ID: "br-staging",
};
const branch = {
  id: "br-preview",
  name: "pr-42-topic-cashfolio-app2",
  parent_id: "br-staging",
  default: false,
  protected: false,
};
const resource: PreviewResource = {
  provider: "neon",
  id: branch.id,
  name: branch.name,
  pr: 42,
};

test("inventory includes both providers and excludes shared/protected/root Neon branches", async () => {
  const client = createPreviewClient(
    env,
    async () => ({
      branches: [
        branch,
        { ...branch, id: "br-protected", protected: true },
        { ...branch, id: "br-root", parent_id: null },
        { ...branch, id: "br-other", parent_id: "br-other-staging" },
        { ...branch, id: "br-default", default: true },
        { ...branch, id: "br-shared", name: "staging" },
      ],
    }),
    () =>
      JSON.stringify([
        { Name: "cashfolio-app" },
        { Name: "cashfolio-app2-pr-42-topic" },
        { Name: "cashfolio-app2-pr-42" },
      ]),
  );
  assert.deepEqual(
    (await client.resources()).map((r) => r.id),
    ["cashfolio-app2-pr-42-topic", "cashfolio-app2-pr-42", "br-preview"],
  );
});

test("Neon deletion confirms absence after a lost response without repeating the write", async () => {
  const calls: string[] = [];
  const client = createPreviewClient(
    env,
    async (url, _token, method = "GET") => {
      calls.push(method);
      if (calls.length === 1) return { branch };
      if (method === "DELETE") throw new Error("lost response");
      throw new ApiError(404, url);
    },
    () => "[]",
  );
  await client.remove(resource);
  assert.deepEqual(calls, ["GET", "DELETE", "GET"]);
});

test("Neon deletion refuses changed ownership and reports failed writes when branch remains", async () => {
  for (const current of [
    { ...branch, name: "staging" },
    { ...branch, protected: true },
    { ...branch, parent_id: "other" },
  ]) {
    let writes = 0;
    const client = createPreviewClient(
      env,
      async (_url, _token, method = "GET") => {
        if (method === "DELETE") writes++;
        return { branch: current };
      },
      () => "[]",
    );
    await assert.rejects(client.remove(resource), /ownership changed/);
    assert.equal(writes, 0);
  }
  let writes = 0;
  const client = createPreviewClient(
    env,
    async (url, _token, method = "GET") => {
      if (method === "DELETE") {
        writes++;
        throw new ApiError(403, url);
      }
      return { branch };
    },
    () => "[]",
  );
  await assert.rejects(
    client.remove(resource),
    (error) => error instanceof ApiError && error.status === 403,
  );
  assert.equal(writes, 1);
});

test("Fly deletion verifies the current inventory after an uncertain response", async () => {
  const flyResource: PreviewResource = {
    provider: "fly",
    id: "cashfolio-app2-pr-42",
    name: "cashfolio-app2-pr-42",
    pr: 42,
  };
  let destroys = 0;
  const client = createPreviewClient(
    env,
    async () => assert.fail(),
    (args) => {
      if (args[1] === "destroy") {
        destroys++;
        throw new Error("lost response");
      }
      return "[]";
    },
  );
  await client.remove(flyResource);
  assert.equal(destroys, 1);
  const failing = createPreviewClient(
    env,
    async () => assert.fail(),
    (args) => {
      if (args[1] === "destroy") throw new Error("unavailable");
      return JSON.stringify([{ Name: flyResource.name }]);
    },
  );
  await assert.rejects(failing.remove(flyResource), /Fly app deletion failed/);
});

test("GitHub 404 preserves unknown PRs; unexpected response ownership is retained for guard checks", async () => {
  const client = createPreviewClient(
    env,
    async (url) => {
      throw new ApiError(404, url);
    },
    () => "[]",
  );
  assert.equal(await client.pull(42), null);
  const unrelated = createPreviewClient(
    env,
    async () => ({
      number: 42,
      state: "closed",
      base: { repo: { full_name: "other/repo" } },
      head: { repo: null },
    }),
    () => "[]",
  );
  assert.equal((await unrelated.pull(42))?.repository, "other/repo");
});
