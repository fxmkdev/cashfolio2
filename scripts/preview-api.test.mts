import assert from "node:assert/strict";
import { test } from "node:test";
import { api, ApiError, neonBranches } from "./preview-api.mts";

test("GET retries transient failures with a bound and respects short Retry-After", async () => {
  let calls = 0;
  const waits: number[] = [];
  const request = api(
    async () =>
      ++calls < 3
        ? new Response("", { status: 503, headers: { "retry-after": "2" } })
        : Response.json({ ok: true }),
    async (ms) => {
      waits.push(Number(ms));
    },
  );
  assert.deepEqual(
    await request(new URL("https://example.com/branches"), "secret"),
    { ok: true },
  );
  assert.deepEqual(waits, [2000, 2000]);
  assert.equal(calls, 3);
});

test("permanent errors and uncertain writes are never blindly retried or logged", async () => {
  for (const method of ["GET", "DELETE"]) {
    let calls = 0;
    const request = api(async () => {
      calls++;
      return new Response("sensitive provider response", {
        status: method === "GET" ? 403 : 503,
      });
    });
    await assert.rejects(
      request(new URL("https://example.com/branches"), "secret", method),
      (error) =>
        error instanceof ApiError &&
        !error.message.includes("sensitive") &&
        !error.message.includes("secret"),
    );
    assert.equal(calls, 1);
  }
});

test("transient read failure is bounded to three attempts", async () => {
  let calls = 0;
  const request = api(
    async () => {
      calls++;
      throw new Error("network detail");
    },
    async () => {},
  );
  await assert.rejects(
    request(new URL("https://example.com/branches"), "secret"),
    /API connection failed/,
  );
  assert.equal(calls, 3);
});

test("Neon discovery follows cursors even after an empty page", async () => {
  const urls: URL[] = [];
  const branches = await neonBranches("project", "secret", async (url) => {
    urls.push(url);
    return urls.length === 1
      ? { branches: [], pagination: { cursor: "next" } }
      : { branches: [{ id: "br-preview", name: "pr-42-cashfolio-app2" }] };
  });
  assert.equal(branches.length, 1);
  assert.equal(urls[1]?.searchParams.get("cursor"), "next");
});

test("invalid or repeated pagination fails before returning a partial inventory", async () => {
  await assert.rejects(
    neonBranches("project", "secret", async () => ({
      branches: [],
      pagination: { cursor: "same" },
    })),
    /Repeated Neon cursor/,
  );
  await assert.rejects(
    neonBranches("project", "secret", async () => ({ branches: null })),
    /Invalid API list/,
  );
});
