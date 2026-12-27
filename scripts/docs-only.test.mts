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
import { test } from "node:test";
import { isDocsOnly } from "./docs-only.mts";

test("classify the complete PR diff from its merge base", (t) => {
  const original = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "docs-only-"));
  t.after(() => {
    process.chdir(original);
    rmSync(dir, { recursive: true, force: true });
  });
  process.chdir(dir);
  const git = (...args: string[]) =>
    execFileSync("git", args).toString().trim();
  const commit = () => {
    git("add", ".");
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.org",
      "commit",
      "-qm",
      "test",
    );
    return git("rev-parse", "HEAD");
  };
  git("init", "-q");
  writeFileSync("app.ts", "code");
  const base = commit();
  assert.equal(isDocsOnly(base, base), false);
  assert.throws(() => isDocsOnly(base, "missing"));

  mkdirSync("docs");
  mkdirSync("apps/cashfolio-app2/docs/ui", { recursive: true });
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
  symlinkSync("README.md", "docs/link.md");
  const link = commit();
  assert.equal(isDocsOnly(`${link}^`, link), false);
});
