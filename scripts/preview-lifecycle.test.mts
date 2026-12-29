import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertPreviewOpen,
  cleanupPreview,
  closedPreviewNumbers,
  previewNumber,
  repository,
  type PreviewClient,
  type PreviewPull,
  type PreviewResource,
} from "./preview-lifecycle.mts";

const closed: PreviewPull = {
  number: 42,
  state: "closed",
  repository,
  headRepository: repository,
};
const fly: PreviewResource = {
  provider: "fly",
  id: "cashfolio-app2-pr-42-topic",
  name: "cashfolio-app2-pr-42-topic",
  pr: 42,
};
const neon: PreviewResource = {
  provider: "neon",
  id: "br-preview",
  name: "pr-42-topic-cashfolio-app2",
  pr: 42,
};

function fixture(pull: PreviewPull | null = closed) {
  const removed: PreviewResource[] = [];
  const client: PreviewClient = {
    resources: async () => ({ resources: [fly, neon], errors: [] }),
    pull: async () => pull,
    remove: async (resource) => {
      removed.push(resource);
    },
  };
  return { client, removed };
}

test("recognizes current and legacy names without selecting shared infrastructure", () => {
  for (const name of ["cashfolio-app2-pr-42", fly.name])
    assert.equal(previewNumber(name, "fly"), 42);
  for (const name of ["pr-42-cashfolio-app2", neon.name])
    assert.equal(previewNumber(name, "neon"), 42);
  for (const name of [
    "cashfolio-app",
    "cashfolio-app-staging",
    "cashfolio-redis",
    "cashfolio-app2-pr-0",
    "cashfolio-app2-pr-042",
    "cashfolio-app2-pr-42-",
    "cashfolio-app2-pr-42-TOPIC",
    "cashfolio-app2-pr-9007199254740993",
    `cashfolio-app2-pr-42-${"a".repeat(60)}`,
  ])
    assert.equal(previewNumber(name, "fly"), null);
  assert.equal(previewNumber("pr-42-other-app", "neon"), null);
});

test("discovery deduplicates PRs and excludes open, missing and unrelated PRs", async () => {
  const { client } = fixture();
  assert.deepEqual(await closedPreviewNumbers(client), {
    numbers: [42],
    errors: [],
  });
  assert.deepEqual(await closedPreviewNumbers(client, 43), {
    numbers: [43],
    errors: [],
  });
  for (const pull of [
    null,
    { ...closed, state: "open" as const },
    { ...closed, repository: "other/repo" },
    { ...closed, headRepository: null },
    { ...closed, headRepository: "fork/repo" },
    { ...closed, number: 43 },
  ]) {
    assert.deepEqual(await closedPreviewNumbers(fixture(pull).client), {
      numbers: [],
      errors: [],
    });
    const { client: guarded, removed } = fixture(pull);
    assert.equal(
      (await cleanupPreview(guarded, 42, true)).results.every(
        (r) => r.outcome === "preserved",
      ),
      true,
    );
    assert.equal(removed.length, 0);
  }
});

test("targeted close queues cleanup before provisioning completes, then inventories under the lock", async () => {
  const { client, removed } = fixture();
  let inventory: PreviewResource[] = [];
  let inventoryReads = 0;
  client.resources = async () => {
    inventoryReads++;
    return { resources: inventory, errors: [] };
  };
  const queued = await closedPreviewNumbers(client, 42);
  assert.deepEqual(queued.numbers, [42]);
  assert.equal(inventoryReads, 0);
  // The deployment completes provisioning before releasing the shared lock.
  inventory = [fly, neon];
  const result = await cleanupPreview(client, queued.numbers[0]!, true);
  assert.deepEqual(
    result.results.map((r) => r.outcome),
    ["deleted", "deleted"],
  );
  assert.equal(inventoryReads, 1);
  assert.deepEqual(removed, inventory);
});

test("dry run reports both providers and apply deletes only the locked PR", async () => {
  const { client, removed } = fixture();
  assert.equal(
    (await cleanupPreview(client, 42, false)).results.every(
      (r) => r.outcome === "would-delete",
    ),
    true,
  );
  assert.equal(removed.length, 0);
  assert.deepEqual((await cleanupPreview(client, 43, true)).results, []);
  assert.equal(
    (await cleanupPreview(client, 42, true)).results.every(
      (r) => r.outcome === "deleted",
    ),
    true,
  );
  assert.deepEqual(removed, [fly, neon]);
});

test("rechecks each deletion and preserves remaining resources when a PR reopens", async () => {
  const { client, removed } = fixture();
  let reads = 0;
  client.pull = async () => ({
    ...closed,
    state: ++reads === 1 ? "closed" : "open",
  });
  assert.deepEqual(
    (await cleanupPreview(client, 42, true)).results.map((r) => r.outcome),
    ["deleted", "preserved"],
  );
  assert.deepEqual(removed, [fly]);
});

test("API uncertainty prevents deletion; partial failures remain visible and other cleanup continues", async () => {
  const { client, removed } = fixture();
  client.pull = async () => {
    throw new Error("GitHub unavailable");
  };
  assert.equal((await cleanupPreview(client, 42, true)).errors.length, 2);
  assert.equal(removed.length, 0);
  await assert.rejects(closedPreviewNumbers(client), /GitHub unavailable/);
  client.pull = async () => closed;
  client.remove = async (resource) => {
    if (resource.provider === "fly") throw new Error("Fly unavailable");
    removed.push(resource);
  };
  const result = await cleanupPreview(client, 42, true);
  assert.deepEqual(
    result.results.map((r) => r.outcome),
    ["failed", "deleted"],
  );
  assert.equal(result.errors.length, 1);
  assert.deepEqual(removed, [neon]);
});

test("late provisioning is refused after closure and on lookup failures", async () => {
  await assert.rejects(
    assertPreviewOpen(fixture().client, 42),
    /refusing preview provisioning/,
  );
  await assert.rejects(
    assertPreviewOpen(fixture(null).client, 42),
    /refusing preview provisioning/,
  );
  await assertPreviewOpen(fixture({ ...closed, state: "open" }).client, 42);
  const { client } = fixture();
  client.pull = async () => {
    throw new Error("lookup failed");
  };
  await assert.rejects(assertPreviewOpen(client, 42), /lookup failed/);
});
