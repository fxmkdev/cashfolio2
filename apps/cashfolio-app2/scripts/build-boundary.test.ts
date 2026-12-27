import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import en from "../src/locales/en.json" with { type: "json" };
import es from "../src/locales/es.json" with { type: "json" };
import de from "../src/locales/de.json" with { type: "json" };
import {
  assertRejectedStartup,
  copyArtifact,
  startArtifact,
} from "./artifact-test-support.ts";

test("the standalone deployment bundles contracts and excludes E2E capabilities", async (t) => {
  const directory = await copyArtifact(t, ".output");
  const serverDirectory = join(directory, "server");
  for (const file of await readdir(serverDirectory, { recursive: true })) {
    assert.doesNotMatch(file, /(?:@mswjs|llhttp\.wasm|(?:^|\/)msw\/)/);
    if (!/\.[mc]?js$/.test(file)) continue;
    const source = await readFile(join(serverDirectory, file), "utf8");
    assert.doesNotMatch(
      source,
      /["']@cashfolio\/book-cache-contracts(?:\/[^"']*)?["']/,
      `Deployment must bundle book-cache contracts in ${file}`,
    );
    assert.doesNotMatch(
      source,
      /Unhandled E2E valuation provider request:|cashfolio-e2e-external-id|History benchmark blocked a provider request|X-History-Benchmark/i,
      `Deployment must exclude synthetic authentication and provider mocks in ${file}`,
    );
  }
  assertRejectedStartup(
    directory,
    { APP_ENVIRONMENT: "e2e" },
    /Unsafe E2E configuration: APP_ENVIRONMENT=e2e requires an E2E build\./,
  );
  await startArtifact(t, directory);
});

test("the server and browser bundles include all translation catalogs", async () => {
  for (const target of ["server", "public"]) {
    const directory = join(".output", target);
    const missing = new Set(
      [en, de, es].flatMap((catalog) => [
        catalog.userSettings.heading,
        catalog.transactions.bookingCount_one,
        catalog.transactions.bookingCount_other,
      ]),
    );
    for (const file of await readdir(directory, { recursive: true })) {
      if (!/\.[mc]?js$/.test(file)) continue;
      const source = await readFile(join(directory, file), "utf8");
      for (const message of missing) {
        // The singular is a prefix of the plural and also appears in announcements.
        if (
          ['"', "'", "`"].some((quote) =>
            source.includes(quote + message + quote),
          )
        ) {
          missing.delete(message);
        }
      }
      if (!missing.size) break;
    }
    assert.deepEqual([...missing], [], `Missing translations in ${target}`);
  }
});
