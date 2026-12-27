import { execFileSync } from "node:child_process";

function github(path: string, fields: string): Record<string, unknown> {
  try {
    // Keep large commit diffs and release notes out of the child process buffer.
    return JSON.parse(
      execFileSync(
        "gh",
        ["api", `repos/{owner}/{repo}/${path}`, "--jq", fields],
        {
          encoding: "utf8",
        },
      ),
    );
  } catch (cause) {
    throw new Error(
      `Cannot verify ${path} on GitHub. Check that the release is published and accessible.`,
      { cause },
    );
  }
}

export function verifyProductionRelease(env: NodeJS.ProcessEnv, api = github) {
  const { GITHUB_REF, GITHUB_SHA, VERSION, VERSION_WITH_SHA } = env;
  const tag = `v${VERSION}`;
  if (
    !/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag) ||
    GITHUB_REF !== `refs/tags/${tag}`
  ) {
    throw new Error(
      "Select a stable release tag (vX.Y.Z) to deploy to production.",
    );
  }

  const release = api(
    `releases/tags/${tag}`,
    "{tag_name, draft, prerelease, published_at}",
  );
  if (
    release.tag_name !== tag ||
    release.draft !== false ||
    release.prerelease !== false ||
    !release.published_at
  ) {
    throw new Error(`${tag} must be a published stable GitHub release.`);
  }

  // Resolve the tag itself. A release's target_commitish can be a branch name.
  const commit = api(`commits/${GITHUB_REF}`, "{sha}");
  const shortSha = VERSION_WITH_SHA?.match(/-([0-9a-f]{4,40})$/)?.[1];
  if (
    !GITHUB_SHA ||
    commit.sha !== GITHUB_SHA ||
    !shortSha ||
    VERSION_WITH_SHA !== `${VERSION}-${shortSha}` ||
    !GITHUB_SHA.startsWith(shortSha)
  ) {
    throw new Error(
      `The deployment image must match the commit tagged ${tag}.`,
    );
  }
}

if (import.meta.main) verifyProductionRelease(process.env);
