import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const rootDocs = new Set(["AGENTS.md", "CONTRIBUTING.md", "README.md"]);

function isDocumentation(path: string) {
  return (
    rootDocs.has(path) ||
    ((path.startsWith("docs/") ||
      path.startsWith("apps/cashfolio-app2/docs/")) &&
      path.endsWith(".md"))
  );
}

export function isDocsOnly(base: string, head: string) {
  // Actions checks out the PR merge commit. A rename on the base branch
  // can carry a Markdown edit into a different file in that checkout.
  return onlyDocsChanged(base, head) && onlyDocsChanged(base, "HEAD");
}

function onlyDocsChanged(base: string, head: string) {
  // Without rename detection, both the deleted and added paths must qualify.
  const diff = execFileSync("git", [
    "diff",
    "--raw",
    "-z",
    "--no-renames",
    "--merge-base",
    base,
    head,
    "--",
  ]);
  const fields = new TextDecoder("utf-8", { fatal: true })
    .decode(diff)
    .split("\0");
  if (fields.pop() !== "" || !fields.length || fields.length % 2 !== 0) {
    return false;
  }

  for (let i = 0; i < fields.length; i += 2) {
    // Only regular files (or an absent side for additions and deletions).
    if (
      !/^:(100644|000000) (100644|000000) [a-f0-9]+ [a-f0-9]+ [AMD]$/.test(
        fields[i],
      ) ||
      !isDocumentation(fields[i + 1])
    ) {
      return false;
    }
  }
  return true;
}

if (import.meta.main) {
  const { BASE_SHA, HEAD_SHA, GITHUB_OUTPUT } = process.env;
  if (!BASE_SHA || !HEAD_SHA || !GITHUB_OUTPUT)
    throw new Error("Missing PR inputs");
  appendFileSync(
    GITHUB_OUTPUT,
    `docs_only=${isDocsOnly(BASE_SHA, HEAD_SHA)}\n`,
  );
}
