import { describe, expect, it } from "vitest";
import { normalizeUserSettingsInput } from "./user-settings-input";

describe("normalizeUserSettingsInput", () => {
  it("accepts Spanish independently of the regional format", () => {
    expect(normalizeUserSettingsInput({ language: "es" })).toEqual({
      language: "es",
    });
    expect(
      normalizeUserSettingsInput({ language: "en", locale: "es-mx" }),
    ).toEqual({ language: "en", locale: "es-MX" });
    expect(() => normalizeUserSettingsInput({ language: "es-MX" })).toThrow(
      "Language must be a supported option.",
    );
  });

  it("normalizes empty fields to null", () => {
    expect(
      normalizeUserSettingsInput({
        name: "  ",
        avatarUrl: "",
        locale: "en-CH",
      }),
    ).toEqual({
      name: null,
      avatarUrl: null,
      locale: "en-CH",
    });
  });

  it("trims text fields and accepts http avatar URLs", () => {
    expect(
      normalizeUserSettingsInput({
        name: "  Ada Lovelace  ",
        avatarUrl: "  http://example.test/ada.png  ",
        locale: "de-CH",
      }),
    ).toEqual({
      name: "Ada Lovelace",
      avatarUrl: "http://example.test/ada.png",
      locale: "de-CH",
    });

    expect(
      normalizeUserSettingsInput({
        name: "Ada",
        avatarUrl: "https://example.test/ada.png",
        locale: "fr-fr",
      }),
    ).toMatchObject({
      avatarUrl: "https://example.test/ada.png",
      locale: "fr-FR",
    });
  });

  it("rejects invalid avatar URLs", () => {
    expect(() =>
      normalizeUserSettingsInput({
        name: "Ada",
        avatarUrl: "example.test/ada.png",
        locale: "en-CH",
      }),
    ).toThrow("Avatar URL must be a valid absolute URL.");

    expect(() =>
      normalizeUserSettingsInput({
        name: "Ada",
        avatarUrl: "ftp://example.test/ada.png",
        locale: "en-CH",
      }),
    ).toThrow("Avatar URL must use HTTP or HTTPS.");
  });

  it("rejects unsupported locales", () => {
    expect(() =>
      normalizeUserSettingsInput({
        name: "Ada",
        avatarUrl: "",
        locale: "pt-BR",
      }),
    ).toThrow("Regional format must be a supported option.");

    expect(() =>
      normalizeUserSettingsInput({
        name: "Ada",
        avatarUrl: "",
        locale: 123,
      }),
    ).toThrow("Regional format must be a string.");
  });

  it("enforces Logto profile field length limits", () => {
    expect(() =>
      normalizeUserSettingsInput({
        name: "a".repeat(129),
        avatarUrl: "",
        locale: "en-CH",
      }),
    ).toThrow("Name cannot be longer than 128 characters.");

    expect(() =>
      normalizeUserSettingsInput({
        name: "Ada",
        avatarUrl: `https://example.test/${"a".repeat(2049)}`,
        locale: "en-CH",
      }),
    ).toThrow("Avatar URL cannot be longer than 2048 characters.");
  });

  it("uses human-readable labels for non-string text fields", () => {
    expect(() =>
      normalizeUserSettingsInput({
        name: 123,
        avatarUrl: "",
        locale: "en-CH",
      }),
    ).toThrow("Name must be a string.");

    expect(() =>
      normalizeUserSettingsInput({
        name: "Ada",
        avatarUrl: 123,
        locale: "en-CH",
      }),
    ).toThrow("Avatar URL must be a string.");
  });
});
