import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";

export const directory = "infra/cashfolio-redis";

export function fingerprint(ref: string) {
  // Include file modes (the entrypoint must be executable), not the app commit.
  const files = [
    "Dockerfile",
    "entrypoint.sh",
    "redis.conf",
    "fly.build.toml",
    "fly.template.toml",
  ];
  const tree = execFileSync("git", [
    "ls-tree",
    ref,
    "--",
    ...files.map((file) => `${directory}/${file}`),
  ]);
  return createHash("sha256").update(tree).digest("hex");
}

export function mainFingerprint() {
  execFileSync("git", ["fetch", "--no-tags", "--depth=1", "origin", "main"]);
  return fingerprint("FETCH_HEAD");
}

if (import.meta.main) {
  const current = fingerprint("HEAD") === mainFingerprint();
  if (!current) console.log("Skipping superseded Redis inputs before queuing.");
  appendFileSync(process.env.GITHUB_OUTPUT!, `current=${current}\n`);
}
