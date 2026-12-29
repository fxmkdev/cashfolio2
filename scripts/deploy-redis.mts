import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const directory = "infra/cashfolio-redis";
const inputsLabel = "cashfolio.redis.inputs";
const verifiedKey = "cashfolio_redis_verified";

export function redisVersion(dockerfile: string) {
  const version = /^FROM redis:(\d+\.\d+\.\d+)@sha256:[a-f0-9]{64}$/m.exec(
    dockerfile,
  )?.[1];
  if (!version) throw new Error("Pin Redis to an exact version and digest.");
  return version;
}

function fingerprint(ref: string) {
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

function mainFingerprint() {
  execFileSync("git", ["fetch", "--no-tags", "--depth=1", "origin", "main"]);
  return fingerprint("FETCH_HEAD");
}

type Machine = {
  id: string;
  state: string;
  config: {
    mounts?: { path: string; name: string; volume: string }[];
    env?: Record<string, string>;
    metadata?: Record<string, string>;
  };
  image_ref: { digest: string; labels?: Record<string, string> };
};
type Snapshot = { id: string; status: string; created_at: string };
type Api = (path: string, body?: object) => Promise<unknown>;

async function machine(api: Api) {
  const machines = (await api("machines")) as Machine[];
  const [vm] = machines;
  const mounts = vm?.config.mounts;
  const mount = mounts?.[0];
  if (
    machines.length !== 1 ||
    !vm.id ||
    !vm.image_ref.digest ||
    mounts?.length !== 1 ||
    mount?.path !== "/data" ||
    mount.name !== "data" ||
    !/^vol_[a-z0-9]+$/.test(mount.volume)
  ) {
    throw new Error(
      "Expected one Redis machine with its data volume mounted at /data.",
    );
  }
  if (
    (vm.image_ref.labels?.[inputsLabel] ||
      vm.config.env?.CASHFOLIO_REDIS_VOLUME) &&
    vm.config.env?.CASHFOLIO_REDIS_VOLUME !== mount.volume
  ) {
    throw new Error(
      "The Redis volume changed. Inspect staging before continuing.",
    );
  }
  return { vm, volume: mount.volume };
}

async function snapshot(
  api: Api,
  volume: string,
  wait: (ms: number) => Promise<void>,
) {
  const path = `volumes/${volume}/snapshots`;
  const list = async () => (await api(path)) as Snapshot[];
  const existing = await list();
  if (existing.some((s) => !s.id || s.status !== "created")) {
    throw new Error(
      "A Redis snapshot is already pending. Retry after it completes.",
    );
  }
  const previous = new Set(existing.map((s) => s.id));
  const start = Math.floor(Date.now() / 1000) * 1000;
  await api(path, {});
  for (let attempt = 0; attempt < 60; attempt++) {
    await wait(5000);
    const fresh = (await list()).find(
      (s) =>
        s.id &&
        !previous.has(s.id) &&
        s.status === "created" &&
        Date.parse(s.created_at) >= start,
    );
    if (fresh) {
      console.log(`Completed snapshot ${fresh.id} of ${volume}.`);
      return;
    }
  }
  throw new Error("No fresh Redis snapshot completed within five minutes.");
}

// Expand credentials only on the machine. The app ACL permits EXISTS but denies PING.
const probe = [
  "sh",
  "-ec",
  'REDISCLI_AUTH="$REDIS_ADMIN_PASS" redis-cli -e --raw --user admin INFO server persistence && ' +
    'REDISCLI_AUTH="$REDIS_APP_PASS" redis-cli -e --raw --user cashfolio-app EXISTS cashfolio:deployment-probe',
];

async function verify(
  api: Api,
  vm: Machine,
  version: string,
  wait: (ms: number) => Promise<void>,
) {
  if (vm.state === "suspended" || vm.state === "stopped") {
    await api(`machines/${vm.id}/start`, {});
  }
  for (let attempt = 0; attempt < 12; attempt++) {
    let result;
    try {
      result = (await api(`machines/${vm.id}/exec`, {
        command: probe,
        timeout: 10,
      })) as { exit_code: number; stdout: string; stderr: string };
    } catch (error) {
      // The machine can still be starting after a resume.
      if (attempt === 11) throw error;
      await wait(5000);
      continue;
    }
    const lines = result.stdout.trim().split(/\r?\n/);
    if (
      result.exit_code === 0 &&
      !result.stderr &&
      lines.includes(`redis_version:${version}`) &&
      lines.includes("loading:0") &&
      lines.includes("aof_enabled:1") &&
      lines.includes("aof_last_write_status:ok") &&
      lines.includes("aof_last_bgrewrite_status:ok") &&
      /^[01]$/.test(lines.at(-1) ?? "")
    ) {
      console.log(`Redis ${version}, AOF and authenticated app read verified.`);
      await api(`machines/${vm.id}/metadata/${verifiedKey}`, {
        value: vm.image_ref.digest,
      });
      return;
    }
    await wait(5000);
  }
  throw new Error(
    `Could not verify Redis ${version}, AOF health and the authenticated app read.`,
  );
}

export async function deployStaging(options: {
  reconcile: boolean;
  inputs: string;
  version: string;
  mainInputs: () => string;
  api: Api;
  build: () => void;
  deploy: (volume: string) => void;
  wait?: (ms: number) => Promise<void>;
}) {
  const {
    reconcile,
    inputs,
    version,
    mainInputs,
    api,
    build,
    deploy,
    wait = sleep,
  } = options;
  if (reconcile && inputs !== mainInputs()) {
    console.log("Skipping superseded Redis inputs.");
    return;
  }
  const { vm, volume } = await machine(api);
  if (reconcile && vm.image_ref.labels?.[inputsLabel] === inputs) {
    if (vm.config.metadata?.[verifiedKey] === vm.image_ref.digest) {
      console.log("Staging Redis is current.");
      return;
    }
    // A previous deploy may have applied the image before verification failed.
    return verify(api, vm, version, wait);
  }

  build();
  await snapshot(api, volume, wait);
  if (reconcile && inputs !== mainInputs()) {
    console.log(
      "Redis inputs changed while preparing the deployment. Skipping.",
    );
    return;
  }
  if ((await machine(api)).volume !== volume)
    throw new Error("Redis volume changed before deployment.");
  deploy(volume);
  const current = await machine(api);
  if (
    current.volume !== volume ||
    current.vm.image_ref.labels?.[inputsLabel] !== inputs
  ) {
    throw new Error(
      "Redis deployment changed the volume or used the wrong image.",
    );
  }
  await verify(api, current.vm, version, wait);
}

async function main() {
  const {
    FLY_APP: app,
    FLY_API_TOKEN: token,
    IMAGE_APP: registry,
    IMAGE_TAG: tag,
    ENVIRONMENT,
    RECONCILE,
    GITHUB_REF,
  } = process.env;
  const reconcile = RECONCILE === "true";
  if (
    !app ||
    !token ||
    !registry ||
    !tag ||
    (ENVIRONMENT !== "staging" && ENVIRONMENT !== "prod") ||
    (reconcile &&
      (ENVIRONMENT !== "staging" || GITHUB_REF !== "refs/heads/main")) ||
    (ENVIRONMENT === "staging" && app !== registry) ||
    (ENVIRONMENT === "prod" && !GITHUB_REF?.startsWith("refs/tags/"))
  ) {
    throw new Error(
      "Invalid Redis deployment target or missing Fly configuration.",
    );
  }
  const inputs = fingerprint("HEAD");
  const version = redisVersion(readFileSync(`${directory}/Dockerfile`, "utf8"));
  const imageTag = ENVIRONMENT === "staging" ? `${tag}-staging` : tag;
  const fly = (...args: string[]) =>
    execFileSync("flyctl", ["deploy", ...args], { stdio: "inherit" });
  const build = () =>
    fly(
      "--app",
      registry,
      "--config",
      `${directory}/fly.build.toml`,
      "--build-only",
      "--image-label",
      imageTag,
      "--label",
      `org.opencontainers.image.version=${tag}`,
      "--label",
      `${inputsLabel}=${inputs}`,
      "--push",
    );
  const deploy = (volume?: string) =>
    fly(
      "--app",
      app,
      "--config",
      `${directory}/fly.generated.toml`,
      "--ha=false",
      "--image",
      `registry.fly.io/${registry}:${imageTag}`,
      ...(volume ? ["--env", `CASHFOLIO_REDIS_VOLUME=${volume}`] : []),
    );
  if (ENVIRONMENT === "prod") {
    build();
    deploy();
    return;
  }

  const api: Api = async (path, body) => {
    const response = await fetch(
      `https://api.machines.dev/v1/apps/${encodeURIComponent(app)}/${path}`,
      {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30000),
      },
    );
    if (!response.ok)
      throw new Error(`Fly ${path} returned HTTP ${response.status}.`);
    if (!body || path.endsWith("/exec")) return response.json();
    await response.body?.cancel();
  };
  await deployStaging({
    reconcile,
    inputs,
    version,
    mainInputs: mainFingerprint,
    api,
    build,
    deploy,
  });
}

if (import.meta.main) await main();
