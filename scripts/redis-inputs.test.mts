import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("the queue admits app-only changes but rejects superseded Redis builds", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "redis-inputs-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.org");
  git("config", "commit.gpgsign", "false");
  git("remote", "add", "origin", ".");
  mkdirSync(join(cwd, "infra/cashfolio-redis"), { recursive: true });
  const config = "infra/cashfolio-redis/redis.conf";
  function commit(path: string, value: string) {
    writeFileSync(join(cwd, path), value);
    git("add", "--", path);
    git("commit", "-qm", value);
    return git("rev-parse", "HEAD");
  }
  const initial = commit(config, "initial");
  const app = commit("app.ts", "unrelated");
  const current = commit(config, "new config");
  const latest = commit("app.ts", "another app change");
  const output = join(cwd, "output");
  for (const revision of [latest, current, app, initial]) {
    git("switch", "--detach", "--quiet", revision);
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL("./redis-inputs.mts", import.meta.url))],
      {
        cwd,
        env: { ...process.env, GITHUB_OUTPUT: output },
        stdio: "pipe",
      },
    );
  }
  assert.equal(
    readFileSync(output, "utf8"),
    "current=true\ncurrent=true\ncurrent=false\ncurrent=false\n",
  );
});
