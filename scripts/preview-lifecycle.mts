export type PreviewResource = {
  provider: "fly" | "neon";
  id: string;
  name: string;
  pr: number;
};

export type PreviewPull = {
  number: number;
  state: "open" | "closed";
  repository: string;
  headRepository: string | null;
};

export interface PreviewClient {
  resources(): Promise<PreviewResource[]>;
  pull(number: number): Promise<PreviewPull | null>;
  remove(resource: PreviewResource): Promise<void>;
}

export const repository = "fxmkdev/cashfolio2";

export function previewNumber(name: string, provider: "fly" | "neon") {
  const pattern =
    provider === "fly"
      ? /^cashfolio-app2-pr-([1-9]\d*)(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?$/
      : /^pr-([1-9]\d*)(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?-cashfolio-app2$/;
  const match = name.match(pattern);
  const number = match ? Number(match[1]) : NaN;
  return name.length <= 63 && Number.isSafeInteger(number) ? number : null;
}

export function ownsPull(pull: PreviewPull | null, number: number) {
  return (
    pull?.number === number &&
    pull.repository === repository &&
    pull.headRepository === repository
  );
}

export async function closedPreviewNumbers(
  client: PreviewClient,
  only?: number,
) {
  const numbers = [...new Set((await client.resources()).map((r) => r.pr))]
    .filter((n) => only === undefined || n === only)
    .sort((a, b) => a - b);
  const closed: number[] = [];
  for (const number of numbers) {
    const pull = await client.pull(number);
    if (ownsPull(pull, number) && pull?.state === "closed") closed.push(number);
  }
  if (closed.length > 256)
    throw new Error("Too many previews for one cleanup matrix.");
  return closed;
}

export async function assertPreviewOpen(
  client: Pick<PreviewClient, "pull">,
  number: number,
) {
  const pull = await client.pull(number);
  if (!ownsPull(pull, number) || pull?.state !== "open") {
    throw new Error(
      `PR #${number} is not a verified open repository PR; refusing preview provisioning.`,
    );
  }
}

export async function cleanupPreview(
  client: PreviewClient,
  number: number,
  apply: boolean,
) {
  const results: {
    resource: PreviewResource;
    outcome: "deleted" | "would-delete" | "preserved" | "failed";
    error?: string;
  }[] = [];
  const errors: Error[] = [];
  const resources = (await client.resources()).filter((r) => r.pr === number);
  for (const resource of resources) {
    // Re-read for each resource: a reopened PR must retain the remaining resources.
    try {
      const pull = await client.pull(number);
      if (!ownsPull(pull, number) || pull?.state !== "closed") {
        results.push({ resource, outcome: "preserved" });
        continue;
      }
      if (apply) await client.remove(resource);
      results.push({ resource, outcome: apply ? "deleted" : "would-delete" });
    } catch (cause) {
      results.push({
        resource,
        outcome: "failed",
        error:
          cause instanceof Error ? cause.message : "Provider request failed.",
      });
      errors.push(
        new Error(`Cleanup failed for ${resource.provider} ${resource.name}`, {
          cause,
        }),
      );
    }
  }
  return { results, errors };
}
