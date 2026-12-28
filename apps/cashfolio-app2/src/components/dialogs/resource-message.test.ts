import { afterEach, expect, it, vi } from "vitest";
import { createAppI18n } from "@/i18n";
import { historyRevisionChanged } from "@/server/period/history/history-revision.server";
import { withResourceRequest } from "@/server/resource-context.server";
import { resourceFailure } from "@/shared/resources/resource-error";
import { fetchWithResourceErrors } from "@/shared/resources/resource-fetch";
import { resourceMessage } from "./resource-message";

afterEach(() => vi.unstubAllGlobals());

it("translates the History server response using only transport metadata", async () => {
  const response = await withResourceRequest(
    new AbortController().signal,
    historyRevisionChanged,
  );
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  const failure = await fetchWithResourceErrors("https://example.test").then(
    () => undefined,
    resourceFailure,
  );
  expect(failure).toEqual({
    code: "history_revision_changed",
    status: 409,
    retryAfter: 0,
  });
  for (const [language, expected] of [
    ["en", "History has changed. Please refresh."],
    ["de", "Der Verlauf hat sich geändert. Bitte aktualisieren Sie die Seite."],
    ["es", "El historial cambió. Actualiza la página."],
  ] as const) {
    const t = createAppI18n(language).getFixedT(null, "mutation");
    expect(resourceMessage(failure?.code, t)).toBe(expected);
    expect(resourceMessage("unknown", t)).toBeUndefined();
    expect(resourceMessage("cancelled", t)).toBeUndefined();
  }
});

it("does not trust arbitrary error objects or provider messages", () => {
  expect(
    resourceFailure(
      Object.assign(new Error("private diagnostics"), {
        code: "provider_request_limit",
      }),
    ),
  ).toBeUndefined();
});
