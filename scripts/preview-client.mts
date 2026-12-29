import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import {
  api,
  ApiError,
  array,
  neonBranches,
  record,
  text,
} from "./preview-api.mts";
import {
  previewNumber,
  repository,
  type PreviewClient,
  type PreviewResource,
} from "./preview-lifecycle.mts";

export function required(env: NodeJS.ProcessEnv, name: string) {
  return text(env[name]);
}

export function createPreviewClient(
  env: NodeJS.ProcessEnv,
  request = api(),
  fly = (args: string[]) => runFly(args),
): PreviewClient {
  if (env.GITHUB_REPOSITORY !== repository)
    throw new Error("Unexpected preview repository.");
  const githubToken = required(env, "GITHUB_TOKEN");
  const flySetupFailed =
    env.FLY_SETUP_OUTCOME !== undefined && env.FLY_SETUP_OUTCOME !== "success";
  const apps = () => {
    if (flySetupFailed)
      throw new Error("Fly setup did not succeed; refusing Fly operations.");
    let parsed: unknown;
    try {
      parsed = JSON.parse(
        fly(["apps", "list", "--org", required(env, "FLY_ORG"), "--json"]),
      );
    } catch {
      throw new Error(
        "Could not read Fly JSON inventory for the preview organization.",
      );
    }
    return array(parsed).map((value) => {
      const app = record(value);
      return {
        name: text(app.Name),
        organization: text(record(app.Organization).Slug),
      };
    });
  };
  const project = env.NEON_STAGING_PROJECT_ID;
  const parent = env.NEON_STAGING_BRANCH_ID;
  const neonToken = env.NEON_API_KEY;
  const branchUrl = (id: string) =>
    new URL(
      `https://console.neon.tech/api/v2/projects/${encodeURIComponent(text(project))}/branches/${encodeURIComponent(id)}`,
    );

  return {
    async pull(number) {
      try {
        const pull = record(
          await request(
            new URL(
              `https://api.github.com/repos/${repository}/pulls/${number}`,
            ),
            githubToken,
          ),
        );
        const base = record(record(pull.base).repo);
        const head = record(pull.head).repo;
        if (
          pull.number !== number ||
          !["open", "closed"].includes(String(pull.state))
        )
          throw new Error("Invalid GitHub PR response.");
        return {
          number,
          state: pull.state as "open" | "closed",
          repository: text(base.full_name),
          headRepository: head == null ? null : text(record(head).full_name),
        };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    async resources() {
      const resources: PreviewResource[] = [];
      const errors: Error[] = [];
      try {
        const candidates: PreviewResource[] = [];
        for (const app of apps()) {
          const { name } = app;
          const pr = previewNumber(name, "fly");
          if (pr !== null && app.organization === required(env, "FLY_ORG"))
            candidates.push({ provider: "fly", id: name, name, pr });
        }
        resources.push(...candidates);
      } catch {
        errors.push(
          new Error(
            flySetupFailed
              ? "Fly setup did not succeed; no Fly resources selected."
              : "Fly preview inventory failed; no Fly resources selected.",
          ),
        );
      }
      try {
        const candidates: PreviewResource[] = [];
        for (const branch of await neonBranches(
          text(project),
          text(neonToken),
          request,
        )) {
          const name = text(branch.name);
          const pr = previewNumber(name, "neon");
          if (
            pr !== null &&
            branch.parent_id === text(parent) &&
            branch.default !== true &&
            branch.protected !== true
          ) {
            candidates.push({
              provider: "neon",
              id: text(branch.id),
              name,
              pr,
            });
          }
        }
        resources.push(...candidates);
      } catch {
        errors.push(
          new Error(
            "Neon preview inventory failed; no Neon resources selected.",
          ),
        );
      }
      return { resources, errors };
    },
    async remove(resource) {
      if (resource.provider === "fly") {
        const current = apps().find((app) => app.name === resource.name);
        if (!current) return;
        if (current.organization !== required(env, "FLY_ORG"))
          throw new Error("Fly preview ownership changed; refusing deletion.");
        try {
          fly(["apps", "destroy", resource.name, "--yes"]);
        } catch {
          // A successful deletion can lose its response. Verify absence before failing.
          if (apps().some((app) => app.name === resource.name))
            throw new Error("Fly app deletion failed.");
        }
        if (apps().some((app) => app.name === resource.name))
          throw new Error("Fly app deletion not confirmed.");
        return;
      }
      const url = branchUrl(resource.id);
      try {
        const current = record(
          record(await request(url, text(neonToken))).branch,
        );
        if (
          current.name !== resource.name ||
          current.parent_id !== text(parent) ||
          current.default === true ||
          current.protected === true
        ) {
          throw new Error("Neon preview ownership changed; refusing deletion.");
        }
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return;
        throw error;
      }
      let writeError: unknown;
      try {
        await request(url, text(neonToken), "DELETE");
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return;
        writeError = error;
      }
      for (let attempt = 0; attempt < 6; attempt++) {
        try {
          await request(url, text(neonToken));
        } catch (error) {
          if (error instanceof ApiError && error.status === 404) return;
          throw error;
        }
        if (writeError) throw writeError;
        await delay(2000);
      }
      throw new Error("Neon branch deletion not confirmed.");
    },
  };
}

function runFly(args: string[]) {
  try {
    return execFileSync("flyctl", args, {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch {
    throw new Error(`flyctl ${args.slice(0, 2).join(" ")} failed.`);
  }
}
