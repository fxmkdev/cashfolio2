import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyProductionRelease } from "./verify-production-release.mts";

const sha = "4abf3f32dd7f8150c061405dddb09fa42249ef6d";
const env = {
  GITHUB_REF: "refs/tags/v0.31.2",
  GITHUB_SHA: sha,
  VERSION: "0.31.2",
  VERSION_WITH_SHA: "0.31.2-4abf3f32",
};
const release = {
  tag_name: "v0.31.2",
  draft: false,
  prerelease: false,
  published_at: "2026-12-27T22:00:00Z",
};

test("checks the selected release, including a rollback, without consulting latest", () => {
  for (const version of ["0.31.2", "0.31.1"]) {
    const tag = `v${version}`;
    const paths: string[] = [];
    verifyProductionRelease(
      {
        ...env,
        GITHUB_REF: `refs/tags/${tag}`,
        VERSION: version,
        VERSION_WITH_SHA: `${version}-4abf3f32`,
      },
      (path) => {
        paths.push(path);
        return path.startsWith("releases/")
          ? { ...release, tag_name: tag }
          : { sha };
      },
    );
    assert.deepEqual(paths, [
      `releases/tags/${tag}`,
      `commits/refs/tags/${tag}`,
    ]);
  }
});

test("rejects branches, arbitrary tags, prereleases and mismatched versions", () => {
  for (const overrides of [
    { GITHUB_REF: "refs/heads/main" },
    { GITHUB_REF: "refs/heads/v0.31.2" },
    { GITHUB_REF: "refs/tags/test", VERSION: "test" },
    { GITHUB_REF: "refs/tags/v0.31.2-rc.1", VERSION: "0.31.2-rc.1" },
    { VERSION: "0.31.3" },
  ]) {
    assert.throws(
      () =>
        verifyProductionRelease({ ...env, ...overrides }, () => assert.fail()),
      /stable release tag/,
    );
  }
});

test("rejects unpublished, draft, prerelease and unrelated GitHub releases", () => {
  for (const overrides of [
    { published_at: null },
    { draft: true },
    { prerelease: true },
    { tag_name: "v0.31.1" },
  ]) {
    assert.throws(
      () => verifyProductionRelease(env, () => ({ ...release, ...overrides })),
      /published stable GitHub release/,
    );
  }
});

test("fails closed if GitHub cannot verify the release or tag", () => {
  for (const missing of ["releases/", "commits/"]) {
    assert.throws(
      () =>
        verifyProductionRelease(env, (path) => {
          if (path.startsWith(missing)) throw new Error("lookup failed");
          return release;
        }),
      /lookup failed/,
    );
  }
});

test("rejects a moved tag or an image for a different version or commit", () => {
  for (const overrides of [
    { GITHUB_SHA: sha.slice(0, -1) + "0" },
    { VERSION_WITH_SHA: "0.31.1-4abf3f32" },
    { VERSION_WITH_SHA: "0.31.2-12345678" },
    { VERSION_WITH_SHA: "" },
  ]) {
    assert.throws(
      () =>
        verifyProductionRelease({ ...env, ...overrides }, (path) =>
          path.startsWith("releases/") ? release : { sha },
        ),
      /deployment image/,
    );
  }
});
