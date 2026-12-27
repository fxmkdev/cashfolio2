import { I18nextProvider } from "react-i18next";
import { createAppI18n, type DisplayLanguage } from "@/i18n";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { useDialogSubmitState } from "../../hooks/use-dialog-submit-state";
import {
  ACCOUNT_BOOK_BUSY_MESSAGE,
  getMutationError,
} from "../../shared/resources/mutation-errors";
import { MutationSubmitFeedback } from "./mutation-submit-feedback";

function render(
  overrides: Partial<ReturnType<typeof useDialogSubmitState>>,
  canRefresh = true,
  language: DisplayLanguage = "en",
) {
  return renderToStaticMarkup(
    <I18nextProvider i18n={createAppI18n(language)}>
      <MantineProvider>
        <MutationSubmitFeedback
          state={{
            isSubmitting: false,
            isWaiting: false,
            isRefreshing: false,
            submissionError: null,
            refreshError: null,
            refreshConstraints: vi.fn(async () => true),
            clearSubmissionError: vi.fn(),
            clearRefreshError: vi.fn(),
            runSubmit: vi.fn(async () => true),
            ...overrides,
          }}
          onRefreshConstraints={canRefresh ? vi.fn(async () => {}) : undefined}
        />
      </MantineProvider>
    </I18nextProvider>,
  );
}
describe("mutation submission feedback", () => {
  it("shows delayed waiting feedback without clearing a draft", () => {
    expect(render({ isSubmitting: true, isWaiting: true })).toContain(
      "Waiting for another change to finish…",
    );
    expect(render({ isSubmitting: true })).not.toContain(
      "Waiting for another change",
    );
  });
  it("offers an explicit retry only for confirmed rollback", () => {
    const busy = render({
      submissionError: getMutationError(new Error(ACCOUNT_BOOK_BUSY_MESSAGE)),
    });
    expect(busy).toContain(ACCOUNT_BOOK_BUSY_MESSAGE);
    expect(busy).toContain("Try Again");
    expect(busy).toContain('type="submit"');
    const network = render({
      submissionError: getMutationError(new TypeError("Failed to fetch")),
    });
    expect(network).toContain("check the saved data before submitting again");
    expect(network).not.toContain("Try Again");
  });
  it("translates confirmed rollback, lost responses and refresh failures independently", () => {
    const busy = render(
      { submissionError: getMutationError({ code: "account_book_busy" }) },
      true,
      "de",
    );
    expect(busy).toContain("Es wurden keine Änderungen gespeichert.");
    expect(busy).toContain("Erneut versuchen");
    const network = render(
      {
        submissionError: getMutationError(new TypeError("Failed to fetch")),
        refreshError: "constraints",
      },
      true,
      "de",
    );
    expect(network).toContain("prüfen Sie die gespeicherten Daten");
    expect(network).toContain("Ihr Entwurf bleibt erhalten.");
    expect(network).not.toContain("Erneut versuchen");
  });
  it.each(["en", "de"] as const)(
    "keeps diagnostics out of the %s alert",
    (language) => {
      const markup = render(
        { submissionError: getMutationError(new Error("private diagnostics")) },
        true,
        language,
      );
      expect(markup).toContain(createAppI18n(language).t("mutation:failed"));
      expect(markup).not.toContain("private diagnostics");
    },
  );
  it("keeps manual recovery available after clearing the submission error", () => {
    const markup = render({
      refreshError: "constraints",
    });
    expect(markup).toContain("Your draft is still here");
    expect(markup).toContain("Refresh Choices");
    expect(
      render(
        { submissionError: getMutationError(new Error("Rejected")) },
        false,
      ),
    ).not.toContain("Refresh Choices");
  });
});
