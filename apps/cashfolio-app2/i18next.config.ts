import { defineConfig } from "i18next-cli";

export default defineConfig({
  locales: ["en", "de", "es"],
  extract: {
    input: "src/**/*.{ts,tsx}",
    ignore: [
      "src/**/*.test.*",
      "src/**/*.stories.*",
      "src/.prisma-client/**",
      "src/routeTree.gen.ts",
    ],
    output: "src/locales/{{language}}.json",
    mergeNamespaces: true,
    defaultNS: "common",
  },
  lint: {
    // Defer hardcoded copy checks until the workflow migrations.
    acceptedTags: ["Trans"],
    checkTranslationPlaceholders: "error",
  },
});
