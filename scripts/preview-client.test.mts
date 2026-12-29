import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "./preview-api.mts";
import { createPreviewClient } from "./preview-client.mts";
import {
  cleanupPreview,
  closedPreviewNumbers,
  repository,
  type PreviewResource,
} from "./preview-lifecycle.mts";

const env = {
  GITHUB_REPOSITORY: repository,
  GITHUB_TOKEN: "github",
  FLY_ORG: "preview-org",
  FLY_SETUP_OUTCOME: "success",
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
const flyApp = (Name: string, Slug = env.FLY_ORG) => ({
  Name,
  Organization: { Slug },
});
const flyResource: PreviewResource = {
  provider: "fly",
  id: "cashfolio-app2-pr-42",
  name: "cashfolio-app2-pr-42",
  pr: 42,
};
const closedPull = {
  number: 42,
  state: "closed",
  base: { repo: { full_name: repository } },
  head: { repo: { full_name: repository } },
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
        flyApp("cashfolio-app"),
        flyApp("cashfolio-app2-pr-42-topic"),
        flyApp("cashfolio-app2-pr-42"),
      ]),
  );
  assert.deepEqual(
    (await client.resources()).resources.map((r) => r.id),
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
  let destroys = 0;
  const client = createPreviewClient(
    env,
    async () => assert.fail(),
    (args) => {
      if (args[1] === "destroy") {
        destroys++;
        throw new Error("lost response");
      }
      assert.deepEqual(args, ["apps", "list", "--org", env.FLY_ORG, "--json"]);
      return JSON.stringify(destroys ? [] : [flyApp(flyResource.name)]);
    },
  );
  await client.remove(flyResource);
  assert.equal(destroys, 1);
  const failing = createPreviewClient(
    env,
    async () => assert.fail(),
    (args) => {
      if (args[1] === "destroy") throw new Error("unavailable");
      return JSON.stringify([flyApp(flyResource.name)]);
    },
  );
  await assert.rejects(failing.remove(flyResource), /Fly app deletion failed/);
});

test("Fly inventory and deletion reject foreign or unknown organization ownership", async () => {
  for (const app of [
    flyApp(flyResource.name, "foreign-org"),
    { Name: flyResource.name },
  ]) {
    let destroys = 0;
    const client = createPreviewClient(
      env,
      async () => ({ branches: [] }),
      (args) => {
        if (args[1] === "destroy") {
          destroys++;
          return "";
        }
        assert.deepEqual(args, [
          "apps",
          "list",
          "--org",
          env.FLY_ORG,
          "--json",
        ]);
        return JSON.stringify([app]);
      },
    );
    assert.deepEqual((await client.resources()).resources, []);
    await assert.rejects(client.remove(flyResource));
    assert.equal(destroys, 0);
  }
  let lists = 0;
  const missingOrg = createPreviewClient(
    { ...env, FLY_ORG: "" },
    async () => ({ branches: [] }),
    () => {
      lists++;
      return "[]";
    },
  );
  assert.equal((await missingOrg.resources()).errors.length, 1);
  await assert.rejects(missingOrg.remove(flyResource));
  assert.equal(lists, 0);
});

test("an app that changes organization between inventory and deletion is preserved", async () => {
  let lists = 0;
  let destroys = 0;
  const client = createPreviewClient(
    env,
    async () => ({ branches: [] }),
    (args) => {
      if (args[1] === "destroy") {
        destroys++;
        return "";
      }
      return JSON.stringify([
        flyApp(flyResource.name, ++lists === 1 ? env.FLY_ORG : "foreign-org"),
      ]);
    },
  );
  const inventory = await client.resources();
  assert.equal(inventory.resources.length, 1);
  await assert.rejects(
    client.remove(inventory.resources[0]!),
    /ownership changed/,
  );
  assert.equal(destroys, 0);
});

test("a Neon inventory failure still discovers and deletes verified Fly resources, then reports failure", async () => {
  let destroyed = false;
  const client = createPreviewClient(
    env,
    async (url) => {
      if (url.hostname === "api.github.com") return closedPull;
      throw new ApiError(403, url);
    },
    (args) => {
      if (args[1] === "destroy") {
        destroyed = true;
        return "";
      }
      return JSON.stringify(destroyed ? [] : [flyApp(flyResource.name)]);
    },
  );
  const discovered = await closedPreviewNumbers(client);
  assert.deepEqual(discovered.numbers, [42]);
  assert.match(discovered.errors[0]!.message, /Neon preview inventory failed/);
  const result = await cleanupPreview(client, 42, true);
  assert.equal(destroyed, true);
  assert.deepEqual(
    result.results.map((r) => r.outcome),
    ["deleted"],
  );
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0]!.message, /Neon preview inventory failed/);
});

test("a Fly inventory failure allows Neon cleanup and reports the failing provider", async () => {
  let writes = 0;
  const client = createPreviewClient(
    env,
    async (url, _token, method = "GET") => {
      if (url.hostname === "api.github.com") return closedPull;
      if (url.pathname.endsWith("/branches")) return { branches: [branch] };
      if (method === "DELETE") {
        writes++;
        return null;
      }
      if (writes) throw new ApiError(404, url);
      return { branch };
    },
    () => {
      throw new Error("flyctl unavailable");
    },
  );
  assert.deepEqual((await closedPreviewNumbers(client)).numbers, [42]);
  const result = await cleanupPreview(client, 42, true);
  assert.equal(writes, 1);
  assert.deepEqual(
    result.results.map((r) => r.outcome),
    ["deleted"],
  );
  assert.match(result.errors[0]!.message, /Fly preview inventory failed/);
});

test("a failed later Neon page discards the entire Neon inventory", async () => {
  const client = createPreviewClient(
    env,
    async (url) => {
      if (url.searchParams.has("cursor")) throw new ApiError(503, url);
      return { branches: [branch], pagination: { next: "page-two" } };
    },
    () => JSON.stringify([flyApp(flyResource.name)]),
  );
  const inventory = await client.resources();
  assert.deepEqual(inventory.resources, [flyResource]);
  assert.equal(inventory.errors.length, 1);
});

test("failed flyctl setup disables Fly even if a binary exists, while Neon cleanup proceeds and reports failure", async () => {
  let writes = 0;
  let flyCalls = 0;
  const client = createPreviewClient(
    { ...env, FLY_SETUP_OUTCOME: "failure" },
    async (url, _token, method = "GET") => {
      if (url.hostname === "api.github.com") return closedPull;
      if (url.pathname.endsWith("/branches")) return { branches: [branch] };
      if (method === "DELETE") {
        writes++;
        return null;
      }
      if (writes) throw new ApiError(404, url);
      return { branch };
    },
    () => {
      flyCalls++;
      return JSON.stringify([flyApp(flyResource.name)]);
    },
  );
  const discovered = await closedPreviewNumbers(client);
  assert.deepEqual(discovered.numbers, [42]);
  assert.equal(discovered.errors.length, 1);
  assert.match(discovered.errors[0]!.message, /Fly setup did not succeed/);
  const result = await cleanupPreview(client, 42, true);
  assert.equal(writes, 1);
  assert.deepEqual(
    result.results.map((r) => r.outcome),
    ["deleted"],
  );
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0]!.message, /Fly setup did not succeed/);
  await assert.rejects(client.remove(flyResource), /refusing Fly operations/);
  assert.equal(flyCalls, 0);
});

test("malformed Fly JSON never exposes response bodies in cleanup errors", async () => {
  const sentinel = "private-fly-response-sentinel";
  const client = createPreviewClient(
    env,
    async () => ({ branches: [] }),
    () => sentinel,
  );
  const inventory = await client.resources();
  assert.equal(inventory.resources.length, 0);
  assert.equal(inventory.errors.length, 1);
  assert.equal(inventory.errors[0]!.message.includes(sentinel), false);
  await assert.rejects(
    client.remove(flyResource),
    (error) =>
      error instanceof Error &&
      /Fly JSON inventory/.test(error.message) &&
      !error.message.includes(sentinel),
  );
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
