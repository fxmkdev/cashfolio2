import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { run } from "./cleanup-preview.mts";
import { repository, type PreviewClient } from "./preview-lifecycle.mts";

test("discovery outputs verified targets and an inventory failure without blocking cleanup", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "preview-cleanup-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = join(directory, "outputs");
  const diagnostics: string[] = [];
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", (message: string) =>
    diagnostics.push(message),
  );
  let removed = false;
  const client: PreviewClient = {
    resources: async () => ({
      resources: [
        {
          provider: "fly",
          id: "cashfolio-app2-pr-42",
          name: "cashfolio-app2-pr-42",
          pr: 42,
        },
      ],
      errors: [
        new Error("Neon preview inventory failed; no Neon resources selected."),
      ],
    }),
    pull: async (number) => ({
      number,
      state: "closed",
      repository,
      headRepository: repository,
    }),
    remove: async () => {
      removed = true;
    },
  };
  await run({ GITHUB_OUTPUT: output }, "discover", client);
  assert.equal(
    readFileSync(output, "utf8"),
    "pr_numbers=[42]\ninventory_failed=true\n",
  );
  await assert.rejects(
    run({ PREVIEW_PR_NUMBER: "42", APPLY_CLEANUP: "true" }, "cleanup", client),
    AggregateError,
  );
  assert.equal(removed, true);
  assert.deepEqual(
    diagnostics,
    Array(2).fill("Neon preview inventory failed; no Neon resources selected."),
  );
});

test("an entirely unavailable inventory reports failure even with no cleanup targets", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "preview-cleanup-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = join(directory, "outputs");
  t.mock.method(console, "log", () => {});
  t.mock.method(console, "error", () => {});
  await run({ GITHUB_OUTPUT: output }, "discover", {
    resources: async () => ({
      resources: [],
      errors: [new Error("Provider inventory failed.")],
    }),
    pull: async () => assert.fail("No PR lookup without resources"),
    remove: async () => assert.fail("No deletion without resources"),
  });
  assert.equal(
    readFileSync(output, "utf8"),
    "pr_numbers=[]\ninventory_failed=true\n",
  );
});

test("targeted discovery queues cleanup without flyctl setup or provider credentials", async (t) => {
  const directory = mkdtempSync(join(tmpdir(), "preview-cleanup-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const output = join(directory, "outputs");
  t.mock.method(console, "log", () => {});
  await run(
    {
      GITHUB_REPOSITORY: repository,
      GITHUB_TOKEN: "github",
      GITHUB_OUTPUT: output,
      PREVIEW_PR_NUMBER: "42",
      FLY_SETUP_OUTCOME: "skipped",
    },
    "discover",
  );
  assert.equal(
    readFileSync(output, "utf8"),
    "pr_numbers=[42]\ninventory_failed=false\n",
  );
});
