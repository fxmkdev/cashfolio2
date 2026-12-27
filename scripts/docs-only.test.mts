import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { isDocsOnly } from "./docs-only.mts";

function git(...args: string[]) {
  return execFileSync("git", args).toString().trim();
}

function commit() {
  git("add", ".");
  git("commit", "-qm", "test");
  return git("rev-parse", "HEAD");
}

function initRepo(t: TestContext) {
  const original = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "docs-only-"));
  t.after(() => {
    process.chdir(original);
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  git("init", "-q");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.org");
  git("config", "commit.gpgsign", "false");
  mkdirSync("docs");
  mkdirSync("apps/cashfolio-app2/docs/ui", { recursive: true });
  writeFileSync("app.ts", "code");
  writeFileSync("docs/guide.md", "guide\n");
  return commit();
}

test("allow only regular Markdown at explicit paths across the whole PR", (t) => {
  const base = initRepo(t);
  assert.equal(isDocsOnly(base, base), false);
  assert.throws(() => isDocsOnly(base, "missing"));
  for (const file of [
    "AGENTS.md",
    "README.md",
    "CONTRIBUTING.md",
    "docs/a b.md",
    "apps/cashfolio-app2/docs/ui/page.md",
  ]) {
    writeFileSync(file, "docs");
  }
  const docs = commit();
  assert.equal(isDocsOnly(base, docs), true);
  renameSync("docs/a b.md", "docs/other.md");
  const renamed = commit();
  assert.equal(isDocsOnly(docs, renamed), true);

  renameSync("app.ts", "docs/code.md");
  const mixed = commit();
  assert.equal(isDocsOnly(base, mixed), false);
  assert.equal(isDocsOnly(renamed, mixed), false);
});

test("reject unknown paths, non-Markdown files and symlinks", (t) => {
  initRepo(t);
  for (const file of [
    "other.md",
    "docs/image.png",
    "apps/cashfolio-app2/docs/story.mdx",
    "docs/code.ts\nREADME.md.txt",
  ]) {
    writeFileSync(file, "other");
    const changed = commit();
    assert.equal(isDocsOnly(`${changed}^`, changed), false, file);
  }
  symlinkSync("../app.ts", "docs/link.md");
  const link = commit();
  assert.equal(isDocsOnly(`${link}^`, link), false);
});

test("reject an edit that lands outside the allowlist after merging", (t) => {
  const original = initRepo(t);
  writeFileSync("docs/guide.md", "updated guide\n");
  const head = commit();
  git("switch", "-q", "--detach", original);
  renameSync("docs/guide.md", "apps/cashfolio-app2/docs/story.mdx");
  const base = commit();
  git("merge", "-q", "--no-edit", head);
  assert.equal(isDocsOnly(base, head), false);
});
