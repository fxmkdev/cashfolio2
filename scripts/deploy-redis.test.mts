import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { deployStaging, redisVersion } from "./deploy-redis.mts";

const version = redisVersion(
  readFileSync("infra/cashfolio-redis/Dockerfile", "utf8"),
);
test("requires an exact Redis release and manifest digest", () => {
  assert.match(version, /^\d+\.\d+\.\d+$/);
  for (const tag of ["8", "8.12.2", "8.12.2@sha256:abcd"]) {
    assert.throws(() => redisVersion(`FROM redis:${tag}`), /Pin Redis/);
  }
});

function staging() {
  const events: string[] = [];
  const mount = { path: "/data", name: "data", volume: "vol_data" };
  const vm = {
    id: "redis",
    state: "suspended",
    config: {
      mounts: [mount],
      env: { CASHFOLIO_REDIS_VOLUME: mount.volume },
      metadata: { cashfolio_redis_verified: "old" },
    },
    image_ref: {
      digest: "old",
      labels: { "cashfolio.redis.inputs": "previous" },
    },
  };
  const state = {
    main: "desired",
    machines: [vm],
    snapshotStatus: "created",
    stdout: [
      `redis_version:${version}`,
      "loading:0",
      "aof_enabled:1",
      "aof_last_write_status:ok",
      "aof_last_bgrewrite_status:ok",
      "0",
      "",
    ].join("\r\n"),
    events,
    vm,
    mount,
  };
  let requested = 0;
  const options = {
    reconcile: true,
    inputs: "desired",
    version,
    mainInputs: () => state.main,
    build: () => events.push("build"),
    deploy: (volume: string) => {
      assert.equal(volume, "vol_data");
      events.push("deploy");
      vm.state = "started";
      vm.image_ref = {
        digest: "new",
        labels: { "cashfolio.redis.inputs": "desired" },
      };
    },
    wait: async () => {},
    api: async (path: string, body?: object) => {
      switch (path) {
        case "machines":
          return state.machines;
        case "volumes/vol_data/snapshots": {
          if (body) {
            requested++;
            events.push("snapshot");
            return;
          }
          const created_at = new Date().toISOString();
          const old = { created_at, id: "vs_old", status: "created" };
          return requested
            ? [
                old,
                {
                  created_at,
                  id: `vs_new_${requested}`,
                  status: state.snapshotStatus,
                },
              ]
            : [old];
        }
        case "machines/redis/start":
          vm.state = "started";
          events.push("start");
          return;
        case "machines/redis/exec":
          assert.match(JSON.stringify(body), /--user cashfolio-app EXISTS/);
          events.push("probe");
          return { exit_code: 0, stdout: state.stdout, stderr: "" };
        case "machines/redis/metadata/cashfolio_redis_verified":
          assert.deepEqual(body, { value: vm.image_ref.digest });
          vm.config.metadata.cashfolio_redis_verified = vm.image_ref.digest;
          events.push("verified");
          return;
        default:
          assert.fail(path);
      }
    },
  };
  return { state, options };
}

test("catches up after missed CI and leaves a current suspended machine asleep", async () => {
  const { state, options } = staging();
  delete (state.vm.image_ref.labels as Record<string, string>)[
    "cashfolio.redis.inputs"
  ];
  await deployStaging(options);
  assert.deepEqual(state.events, [
    "build",
    "snapshot",
    "deploy",
    "probe",
    "verified",
  ]);
  state.events.length = 0;
  state.vm.state = "suspended";
  await deployStaging(options);
  assert.equal(state.events.length, 0);
});

test("manual deployment can override main and the next successful run reconciles it", async () => {
  const { state, options } = staging();
  state.main = "newer";
  await deployStaging({ ...options, reconcile: false });
  assert.ok(state.events.includes("deploy"));
  state.events.length = 0;
  await deployStaging({
    ...options,
    inputs: "newer",
    deploy: (volume) => {
      options.deploy(volume);
      state.vm.image_ref.labels["cashfolio.redis.inputs"] = "newer";
    },
  });
  assert.deepEqual(state.events, [
    "build",
    "snapshot",
    "deploy",
    "probe",
    "verified",
  ]);
});

test("stale runs skip deployment even if main advances during the build", async () => {
  const { state, options } = staging();
  await deployStaging({ ...options, mainInputs: () => "newer" });
  assert.equal(state.events.length, 0);
  await deployStaging({
    ...options,
    build: () => {
      state.main = "newer";
    },
  });
  assert.ok(!state.events.includes("deploy"));
});

test("an old completed snapshot and a new pending snapshot cannot authorize deployment", async () => {
  const { state, options } = staging();
  state.snapshotStatus = "pending";
  await assert.rejects(deployStaging(options), /No fresh/);
  assert.deepEqual(state.events, ["build", "snapshot"]);
});

test("refuses ambiguous machines, missing mounts and volume changes", async () => {
  const { state, options } = staging();
  state.machines.push(state.vm);
  await assert.rejects(deployStaging(options), /Expected one/);
  state.machines.pop();
  state.mount.path = "/other";
  await assert.rejects(deployStaging(options), /Expected one/);
  assert.equal(state.events.length, 0);
  state.mount.path = "/data";
  await assert.rejects(
    deployStaging({
      ...options,
      deploy: () => {
        state.mount.volume = "vol_other";
      },
    }),
    /volume changed/,
  );
  assert.ok(!state.events.includes("verified"));
});

test("rejects a deployment that did not apply the requested image", async () => {
  const { state, options } = staging();
  await assert.rejects(
    deployStaging({ ...options, deploy: () => {} }),
    /wrong image/,
  );
  assert.ok(!state.events.includes("probe"));
});

test("rechecks failed probes without another deployment", async () => {
  for (const field of [
    `redis_version:${version}`,
    "loading:0",
    "aof_enabled:1",
    "aof_last_write_status:ok",
    "aof_last_bgrewrite_status:ok",
    "\r\n0\r\n",
  ]) {
    const { state, options } = staging();
    const healthy = state.stdout;
    state.stdout = healthy.replace(field, "failure");
    await assert.rejects(deployStaging(options), /Could not verify/);
    assert.ok(!state.events.includes("verified"));
    state.stdout = healthy;
    state.vm.state = "suspended";
    state.events.length = 0;
    await deployStaging(options);
    assert.deepEqual(state.events, ["start", "probe", "verified"]);
  }
});
