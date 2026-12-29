import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

import { probe, healthy, redisVersion } from "./check-redis-image.mts";
import { directory, fingerprint, mainFingerprint } from "./redis-inputs.mts";

const inputsLabel = "cashfolio.redis.inputs";
const verifiedKey = "cashfolio_redis_verified";

type Machine = {
  id: string;
  state: string;
  version: string;
  updated_at: string;
  checks?: { name: string; status: string; updated_at: string }[];
  events?: { type: string; status: string; timestamp: number }[];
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
    !vm.version ||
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

// A loopback probe can pass even if Fly cannot reach the Redis listener.
async function waitForService(
  api: Api,
  expected: Machine,
  wait: (ms: number) => Promise<void>,
) {
  for (let attempt = 0; attempt < 12; attempt++) {
    if (attempt) await wait(5000);
    const { vm } = await machine(api);
    if (
      vm.id !== expected.id ||
      vm.version !== expected.version ||
      vm.image_ref.digest !== expected.image_ref.digest
    ) {
      throw new Error("Redis machine changed during verification.");
    }
    // Fly returns the latest events for this machine version, newest first.
    const started = vm.events?.find(
      (event) =>
        event.status === "started" &&
        (event.type === "start" || event.type === "launch"),
    );
    // When the start event has aged out, require a check at least as recent
    // as the last machine event instead of accepting an undated deployment.
    const since = started?.timestamp ?? Date.parse(vm.updated_at);
    const checks = vm.checks?.filter((check) =>
      /^servicecheck-\d+-tcp-6379$/.test(check.name),
    );
    if (
      vm.state === "started" &&
      checks?.length &&
      checks.every(
        (check) =>
          check.status === "passing" && Date.parse(check.updated_at) >= since,
      )
    ) {
      return;
    }
  }
  throw new Error(
    "Fly TCP service check on port 6379 did not pass for this Redis deployment.",
  );
}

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
    if (healthy(result, version)) {
      await waitForService(api, vm, wait);
      console.log(
        `Redis ${version}, AOF, authenticated app read and Fly TCP service verified.`,
      );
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

export function deploymentTarget(env: NodeJS.ProcessEnv) {
  const {
    FLY_APP: app,
    FLY_API_TOKEN: token,
    IMAGE_APP: registry,
    IMAGE_TAG: tag,
    ENVIRONMENT,
    RECONCILE,
    GITHUB_REF,
  } = env;
  if (!app || !token || !registry || !tag) {
    throw new Error("Missing Fly configuration for Redis.");
  }
  const reconcile = RECONCILE === "true";
  const manual = RECONCILE === "false";
  const main = GITHUB_REF === "refs/heads/main";
  const fromTag = GITHUB_REF?.startsWith("refs/tags/");
  const staging = ENVIRONMENT === "staging" && app === registry;
  const production = ENVIRONMENT === "prod" && app !== registry;
  const allowed =
    (staging && reconcile && main) ||
    (staging && manual && (main || fromTag)) ||
    (production && manual && fromTag);
  if (!allowed) {
    throw new Error("Invalid Redis deployment target or source.");
  }
  return { app, token, registry, tag, reconcile, production };
}

const configPath = `${directory}/fly.generated.toml`;

export function checkMount(config: {
  mounts?: { source: string; destination: string; processes?: string[] }[];
}) {
  const mount = config.mounts?.[0];
  if (
    config.mounts?.length !== 1 ||
    mount?.source !== "data" ||
    mount.destination !== "/data" ||
    (mount.processes?.length && !mount.processes.includes("app"))
  ) {
    throw new Error(
      "Redis deployment must keep the data volume mounted at /data.",
    );
  }
}

function imageOperations(
  target: ReturnType<typeof deploymentTarget>,
  inputs: string,
) {
  const { app, registry, tag, production } = target;
  const imageTag = production ? tag : `${tag}-staging`;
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
      configPath,
      "--ha=false",
      "--image",
      `registry.fly.io/${registry}:${imageTag}`,
      ...(volume ? ["--env", `CASHFOLIO_REDIS_VOLUME=${volume}`] : []),
    );
  return { build, deploy };
}

function machinesApi(app: string, token: string): Api {
  return async (path, body) => {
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
}

async function main() {
  const target = deploymentTarget(process.env);
  const inputs = fingerprint("HEAD");
  const version = redisVersion(readFileSync(`${directory}/Dockerfile`, "utf8"));
  const { build, deploy } = imageOperations(target, inputs);
  if (target.production) {
    build();
    deploy();
    return;
  }
  // Inspect the proposed mount before flyctl can replace the current one.
  const config = execFileSync(
    "flyctl",
    ["config", "show", "--local", "--config", configPath],
    { encoding: "utf8" },
  );
  checkMount(JSON.parse(config));
  await deployStaging({
    reconcile: target.reconcile,
    inputs,
    version,
    mainInputs: mainFingerprint,
    api: machinesApi(target.app, target.token),
    build,
    deploy,
  });
}

if (import.meta.main) await main();
