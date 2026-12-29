import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

export function redisVersion(dockerfile: string) {
  const version = /^FROM redis:(\d+\.\d+\.\d+)@sha256:[a-f0-9]{64}$/m.exec(
    dockerfile,
  )?.[1];
  if (!version) throw new Error("Pin Redis to an exact version and digest.");
  return version;
}

// Expand credentials only inside the container. The app ACL permits EXISTS but denies PING.
export const probe = [
  "sh",
  "-ec",
  'REDISCLI_AUTH="${REDIS_ADMIN_PASS:?}" redis-cli -e --raw --user admin INFO server persistence && ' +
    'REDISCLI_AUTH="$REDIS_ADMIN_PASS" redis-cli -e --raw --user admin CONFIG GET dir && ' +
    'REDISCLI_AUTH="${REDIS_APP_PASS:?}" redis-cli -e --raw --user cashfolio-app EXISTS cashfolio:deployment-probe',
];

export function healthy(
  result: { exit_code: number | null; stdout: string; stderr: string },
  version: string,
) {
  const lines = result.stdout.trim().split(/\r?\n/);
  return (
    result.exit_code === 0 &&
    !result.stderr &&
    lines.includes(`redis_version:${version}`) &&
    lines.includes("loading:0") &&
    lines.includes("aof_enabled:1") &&
    lines.includes("aof_last_write_status:ok") &&
    lines.includes("aof_last_bgrewrite_status:ok") &&
    lines.at(-3) === "dir" &&
    lines.at(-2) === "/data" &&
    /^[01]$/.test(lines.at(-1) ?? "")
  );
}

async function checkImage() {
  const dockerfile = "infra/cashfolio-redis/Dockerfile";
  const version = redisVersion(readFileSync(dockerfile, "utf8"));
  const docker = (...args: string[]) =>
    execFileSync("docker", args, { encoding: "utf8" }).trim();
  const image = docker("build", "--quiet", "--file", dockerfile, ".");
  const container = docker(
    "run",
    "--detach",
    "--network",
    "none",
    "--env",
    "REDIS_ADMIN_PASS=test-admin",
    "--env",
    "REDIS_APP_PASS=test-app",
    image,
  );
  try {
    for (let i = 0; i < 30; i++) {
      const { status, stdout, stderr } = spawnSync(
        "docker",
        ["exec", container, ...probe],
        { encoding: "utf8", timeout: 5000 },
      );
      if (healthy({ exit_code: status, stdout, stderr }, version)) {
        console.log(`Redis ${version} passed the deployment probe.`);
        return;
      }
      await sleep(1000);
    }
    throw new Error(
      `Redis ${version} failed the deployment probe.\n${docker("logs", "--tail", "20", container)}`,
    );
  } finally {
    docker("rm", "--force", "--volumes", container);
  }
}

if (import.meta.main) await checkImage();
