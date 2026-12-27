import { describe, expect, test } from "vitest";
import { resolveAppVersion } from "./app-version.server";

describe("resolveAppVersion", () => {
  test.each(["1.2.3", "1.2.3-preview.42"])(
    "prefers the runtime version %s over package metadata",
    async (version) => {
      await expect(
        resolveAppVersion({
          env: { npm_package_version: ` ${version} ` },
          packageJsonPaths: ["/app/package.json"],
          readPackageJson: async () => JSON.stringify({ version: "0.0.0" }),
        }),
      ).resolves.toBe(version);
    },
  );

  test("falls back to package metadata from the runtime filesystem", async () => {
    await expect(
      resolveAppVersion({
        env: { npm_package_version: "" },
        packageJsonPaths: ["/app/apps/cashfolio-app2/package.json"],
        readPackageJson: async () => JSON.stringify({ version: "2.3.4" }),
      }),
    ).resolves.toBe("2.3.4");
  });

  test("builds runtime package paths from env and cwd", async () => {
    const readPaths: string[] = [];

    await expect(
      resolveAppVersion({
        cwd: "/app",
        env: { npm_package_json: "/app/package.json" },
        readPackageJson: async (filePath) => {
          readPaths.push(filePath);

          return filePath === "/app/apps/cashfolio-app2/package.json"
            ? JSON.stringify({ version: "3.4.5" })
            : JSON.stringify({ name: "cashfolio2" });
        },
      }),
    ).resolves.toBe("3.4.5");

    expect(readPaths).toEqual([
      "/app/package.json",
      "/app/apps/cashfolio-app2/package.json",
    ]);
  });

  test("returns unknown when no valid version is available", async () => {
    await expect(
      resolveAppVersion({
        env: { npm_package_version: " " },
        packageJsonPaths: [
          "/app/package.json",
          "/app/apps/cashfolio-app2/package.json",
        ],
        readPackageJson: async (filePath) => {
          if (filePath.endsWith("package.json")) {
            return JSON.stringify({ name: "cashfolio-app2" });
          }

          throw new Error("missing file");
        },
      }),
    ).resolves.toBe("unknown");
  });
});
