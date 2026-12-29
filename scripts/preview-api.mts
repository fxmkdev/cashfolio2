import { setTimeout as delay } from "node:timers/promises";

export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, url: URL) {
    super(`API request failed (${status}): ${url.origin}${url.pathname}`);
    this.status = status;
  }
}

export function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Invalid API object; refusing partial cleanup inventory.");
  }
  return value as Record<string, unknown>;
}

export function array(value: unknown): unknown[] {
  if (!Array.isArray(value))
    throw new Error("Invalid API list; refusing partial cleanup inventory.");
  return value;
}

export function text(value: unknown): string {
  if (typeof value !== "string" || value.length === 0)
    throw new Error("Missing API identifier.");
  return value;
}

export function api(
  fetcher: typeof fetch = fetch,
  sleep: (milliseconds: number) => Promise<void> = delay,
) {
  return async function request(
    url: URL,
    token: string,
    method = "GET",
  ): Promise<unknown> {
    // Reads can retry. An uncertain write is checked by its caller before any retry.
    for (let attempt = 0; ; attempt++) {
      let response: Response;
      try {
        response = await fetcher(url, {
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(20_000),
        });
      } catch {
        if (method !== "GET" || attempt === 2)
          throw new Error(
            `API connection failed: ${url.origin}${url.pathname}`,
          );
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      if (!response.ok) {
        if (
          method === "GET" &&
          attempt < 2 &&
          [408, 429, 500, 502, 503, 504].includes(response.status)
        ) {
          const retryAfter = Number(response.headers.get("retry-after"));
          await sleep(
            Math.min(
              30_000,
              Math.max(
                1000 * 2 ** attempt,
                Number.isFinite(retryAfter) ? retryAfter * 1000 : 0,
              ),
            ),
          );
          continue;
        }
        throw new ApiError(response.status, url);
      }
      if (response.status === 204) return null;
      try {
        return await response.json();
      } catch {
        throw new Error("Invalid API JSON response.");
      }
    }
  };
}

export async function neonBranches(
  project: string,
  token: string,
  request = api(),
) {
  const branches: Record<string, unknown>[] = [];
  let cursor: string | undefined;
  const seen = new Set<string>();
  do {
    const url = new URL(
      `https://console.neon.tech/api/v2/projects/${encodeURIComponent(project)}/branches`,
    );
    url.searchParams.set("limit", "100");
    if (cursor) url.searchParams.set("cursor", cursor);
    const page = record(await request(url, token));
    branches.push(...array(page.branches).map(record));
    const next =
      page.pagination == null ? undefined : record(page.pagination).next;
    cursor = next == null || next === "" ? undefined : text(next);
    if (cursor && seen.has(cursor))
      throw new Error("Repeated Neon cursor; refusing incomplete inventory.");
    if (cursor) seen.add(cursor);
  } while (cursor);
  return branches;
}
