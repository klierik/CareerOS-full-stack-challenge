import type { StorybookConfig } from "@storybook/react-vite";
import { dirname } from "path";
import { fileURLToPath } from "url";

const config: StorybookConfig = {
  stories: ["../app/**/*.stories.@(ts|tsx)"],
  addons: [getAbsolutePath("@storybook/addon-docs"), getAbsolutePath("@storybook/addon-a11y")],
  framework: {
    name: getAbsolutePath("@storybook/react-vite"),
    options: {},
  },
  viteFinal: async (viteConfig) => {
    // Storybook auto-loads the app's vite.config.ts, which registers the React
    // Router plugin — that plugin errors outside a full RR build. Strip it here.
    // Tailwind (@tailwindcss/vite) and vite-tsconfig-paths (the `~` alias) come
    // from the same config and are intentionally kept.
    viteConfig.plugins = (viteConfig.plugins ?? []).flat(10).filter((plugin) => {
      const name =
        plugin && typeof plugin === "object" && "name" in plugin
          ? String((plugin as { name?: string }).name)
          : "";
      return !name.startsWith("react-router");
    }) as typeof viteConfig.plugins;
    return viteConfig;
  },
};

export default config;

function getAbsolutePath(value: string): string {
  return dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));
}
