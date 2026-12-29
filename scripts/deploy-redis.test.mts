import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  deployStaging,
  checkMount,
  deploymentTarget,
} from "./deploy-redis.mts";
import { redisVersion } from "./check-redis-image.mts";

const version = redisVersion(
  readFileSync("infra/cashfolio-redis/Dockerfile", "utf8"),
);
test("requires an exact Redis release and manifest digest", () => {
  assert.match(version, /^\d+\.\d+\.\d+$/);
  for (const tag of ["8", "8.12.2", "8.12.2@sha256:abcd"]) {
    assert.throws(() => redisVersion(`FROM redis:${tag}`), /Pin Redis/);
  }
});

test("only main may reconcile staging and production requires a manual tag", () => {
  const env = {
    ENVIRONMENT: "staging",
    FLY_APP: "staging",
    IMAGE_APP: "staging",
    IMAGE_TAG: "v1.0.0-example",
    FLY_API_TOKEN: "example",
    RECONCILE: "true",
    GITHUB_REF: "refs/heads/main",
  };
  const tag = "refs/tags/v1.0.0";
  const prod = {
    ...env,
    ENVIRONMENT: "prod",
    FLY_APP: "production",
    RECONCILE: "false",
    GITHUB_REF: tag,
  };
  assert.equal(deploymentTarget(prod).production, true);
  assert.equal(deploymentTarget(env).reconcile, true);
  assert.equal(
    deploymentTarget({ ...env, GITHUB_REF: tag, RECONCILE: "false" }).reconcile,
    false,
  );
  for (const invalid of [
    { ...env, RECONCILE: undefined },
    { ...env, FLY_APP: "production" },
    { ...env, GITHUB_REF: tag },
    { ...env, GITHUB_REF: "refs/pull/1/merge" },
    { ...prod, RECONCILE: "true" },
    { ...prod, FLY_APP: env.IMAGE_APP },
    { ...prod, GITHUB_REF: env.GITHUB_REF },
  ])
    assert.throws(() => deploymentTarget(invalid), /Invalid Redis/);
});

test("checks the proposed volume before deployment", () => {
  const mount = { source: "data", destination: "/data" };
  checkMount({ mounts: [mount] });
  for (const mounts of [
    [],
    [mount, mount],
    [{ ...mount, source: "new" }],
    [{ ...mount, destination: "/tmp" }],
    [{ ...mount, processes: ["worker"] }],
  ]) {
    assert.throws(() => checkMount({ mounts }), /data volume/);
  }
});

function fixture() {
  const events: string[] = [];
  const mount = { path: "/data", name: "data", volume: "vol_data" };
  const vm = {
    id: "redis",
    version: "deployment",
    updated_at: "2026-12-29T20:30:00Z",
    checks: [
      {
        name: "servicecheck-00-tcp-6379",
        status: "passing",
        updated_at: "2026-12-29T20:30:10Z",
      },
    ],
    events: [
      {
        type: "start",
        status: "started",
        timestamp: Date.parse("2026-12-29T20:30:00Z"),
      },
    ],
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
      "dir",
      "/data",
      "0",
      "",
    ].join("\r\n"),
    events,
    vm,
    mount,
  };
  return state;
}

function staging() {
  const state = fixture();
  const { vm, events } = state;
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
    api: mockApi(state),
  };
  return { state, options };
}

function mockApi(state: ReturnType<typeof fixture>) {
  const { vm, events } = state;
  let requested = 0;
  return async (path: string, body?: object) => {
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
  };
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
    "/data",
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

test("a successful local probe waits for the Fly TCP service, including on retry", async () => {
  const { state, options } = staging();
  const check = state.vm.checks[0];
  check.status = "critical";
  let waits = 0;
  await assert.rejects(
    deployStaging({
      ...options,
      wait: async () => {
        waits++;
      },
    }),
    /TCP service check/,
  );
  assert.deepEqual(state.events, ["build", "snapshot", "deploy", "probe"]);
  assert.equal(state.vm.config.metadata.cashfolio_redis_verified, "old");
  assert.ok(waits > 1 && waits <= 13);

  state.events.length = 0;
  state.vm.state = "suspended";
  await deployStaging({
    ...options,
    wait: async () => {
      check.status = "passing";
    },
  });
  assert.deepEqual(state.events, ["start", "probe", "verified"]);
  assert.equal(state.vm.config.metadata.cashfolio_redis_verified, "new");
});

test("missing, unrelated and stale passing checks cannot authorize verification", async () => {
  for (const checks of [
    [],
    [{ name: "servicecheck-00-tcp-6380" }],
    [{ name: "servicecheck-00-http-6379" }],
    [{ updated_at: "2026-12-29T20:29:00Z" }],
  ]) {
    const { state, options } = staging();
    state.vm.checks = checks.map((check) => ({
      ...state.vm.checks[0],
      ...check,
    }));
    await assert.rejects(deployStaging(options), /TCP service check/);
    assert.ok(!state.events.includes("verified"));
  }
});

test("a different Fly deployment cannot satisfy a pending verification", async () => {
  const { state, options } = staging();
  state.vm.checks[0].status = "warning";
  await assert.rejects(
    deployStaging({
      ...options,
      wait: async () => {
        if (state.events.includes("probe")) {
          state.machines = [
            {
              ...state.vm,
              version: "replacement",
              checks: [{ ...state.vm.checks[0], status: "passing" }],
            },
          ];
        }
      },
    }),
    /machine changed/,
  );
  assert.ok(!state.events.includes("verified"));
});

test("a passing check must still be fresh when the start event is missing", async () => {
  const { state, options } = staging();
  state.vm.events = [];
  state.vm.updated_at = "2026-12-29T20:31:00Z";
  await assert.rejects(deployStaging(options), /TCP service check/);
  assert.ok(!state.events.includes("verified"));
});
