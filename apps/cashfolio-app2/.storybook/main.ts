import { fileURLToPath } from "node:url";
import type { StorybookConfig } from "@storybook/react-vite";

const TANSTACK_START_PLUGIN_PATTERN =
  /tanstack-(react-)?start|react-start|start-core/i;

function toFilePath(relativePath: string) {
  return fileURLToPath(new URL(relativePath, import.meta.url));
}

const config: StorybookConfig = {
  core: {
    builder: {
      name: "@storybook/builder-vite",
      options: {
        viteConfigPath: ".storybook/vite.config.ts",
      },
    },
  },
  stories: ["../src/**/*.stories.@(js|jsx|mjs|ts|tsx)", "../docs/**/*.mdx"],
  addons: ["@storybook/addon-docs", "@storybook/addon-vitest"],
  tags: {
    regression: { defaultFilterSelection: "exclude" },
  },
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  storySorts: [
    (a, b) => {
      const roots = ["Start Here", "Components", "Screens"];
      const priority = ["Docs", "Overview", "Default", "Create", "Edit"];
      const left = [...a.title.split("/"), a.name];
      const right = [...b.title.split("/"), b.name];
      for (
        let index = 0;
        index < Math.max(left.length, right.length);
        index++
      ) {
        const x = left[index] ?? "";
        const y = right[index] ?? "";
        if (x === y) continue;
        const order = index === 0 ? roots : priority;
        const xRank = order.includes(x) ? order.indexOf(x) : order.length;
        const yRank = order.includes(y) ? order.indexOf(y) : order.length;
        return (
          xRank - yRank || x.localeCompare(y, undefined, { numeric: true })
        );
      }
      return 0;
    },
  ],
  async viteFinal(viteConfig) {
    const filteredPlugins = (viteConfig.plugins ?? []).filter((plugin) => {
      if (!plugin || typeof plugin !== "object" || !("name" in plugin)) {
        return true;
      }

      const name = String(plugin.name ?? "");
      return !TANSTACK_START_PLUGIN_PATTERN.test(name);
    });

    return {
      ...viteConfig,
      plugins: filteredPlugins,
      resolve: {
        ...(viteConfig.resolve ?? {}),
        alias: {
          ...(viteConfig.resolve?.alias ?? {}),
          "@": toFilePath("../src"),
          "#tanstack-start-entry": toFilePath("./tanstack-start-entry.stub.ts"),
          "#tanstack-router-entry": toFilePath(
            "./tanstack-router-entry.stub.ts",
          ),
          "#tanstack-start-plugin-adapters": toFilePath(
            "./tanstack-start-plugin-adapters.stub.ts",
          ),
          "#tanstack-start-server-fn-resolver": toFilePath(
            "./tanstack-start-server-fn-resolver.stub.ts",
          ),
          "tanstack-start-manifest:v": toFilePath(
            "./tanstack-start-manifest.stub.ts",
          ),
          "tanstack-start-injected-head-scripts:v": toFilePath(
            "./tanstack-start-injected-head-scripts.stub.ts",
          ),
          "@tanstack/start-storage-context": toFilePath(
            "./tanstack-start-storage-context.stub.ts",
          ),
        },
      },
    };
  },
};

export default config;
