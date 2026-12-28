import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import type { StorybookConfig } from "@storybook/react-vite";

// Storybook runs on plain Vite, not on vite.config.ts. That file loads the vinext
// and Cloudflare plugins, which Storybook does not need (and which expect the
// Workers runtime). Everything Storybook needs is set here instead: Tailwind v4,
// the "@/" alias, and mocks for the next/* modules the components import.
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const mock = (file: string) => resolve(here, "mocks", file);

// Pre-bundle the packages the stories use. If Vite finds one of them while a test run is
// going, it re-bundles and reloads the page, which can leave two copies of React in
// the iframe. Listing them here means the bundle is ready before the first story.
const PREBUNDLE = [
  "react",
  "react-dom",
  "react-dom/client",
  "react-dom/server",
  "react/jsx-runtime",
  "react/jsx-dev-runtime",
  "next-themes",
  "sonner",
  "react-hook-form",
  "@hookform/resolvers/zod",
  "zod",
  "lucide-react",
  "class-variance-authority",
  "clsx",
  "tailwind-merge",
  "better-auth/react",
  "better-auth/client/plugins",
  "axe-core",
  "@codemirror/commands",
  "@codemirror/lang-javascript",
  "@codemirror/lang-python",
  "@codemirror/language",
  "@codemirror/state",
  "@codemirror/view",
  "@lezer/highlight",
  "@xyflow/react",
  "react-markdown",
  "remark-gfm",
  "github-slugger",
  "@radix-ui/react-avatar",
  "@radix-ui/react-checkbox",
  "@radix-ui/react-dialog",
  "@radix-ui/react-dropdown-menu",
  "@radix-ui/react-label",
  "@radix-ui/react-select",
  "@radix-ui/react-slot",
  "@radix-ui/react-switch",
  "@radix-ui/react-tabs",
  "@radix-ui/react-tooltip",
];

const config: StorybookConfig = {
  stories: ["../components/**/*.stories.@(ts|tsx)", "../stories/**/*.stories.@(ts|tsx)"],
  addons: ["@storybook/addon-a11y", "@storybook/addon-vitest"],
  framework: "@storybook/react-vite",
  typescript: { reactDocgen: false },
  core: {
    builder: { name: "@storybook/builder-vite", options: { viteConfigPath: null } },
    disableTelemetry: true,
  },
  viteFinal: async (config) => {
    config.plugins = [...(config.plugins ?? []), tailwindcss()];
    // Order matters: the specific mocks come before the general "@/" alias.
    // tsconfig sets jsx "preserve" for Next. Storybook must compile TSX itself.
    config.oxc = { ...config.oxc, jsx: { runtime: "automatic" } };
    config.optimizeDeps = {
      ...config.optimizeDeps,
      include: [...new Set([...(config.optimizeDeps?.include ?? []), ...PREBUNDLE])],
    };
    config.resolve = {
      ...config.resolve,
      alias: [
        { find: /^next\/link$/, replacement: mock("next-link.tsx") },
        { find: /^next\/navigation$/, replacement: mock("next-navigation.ts") },
        { find: /^@\/lib\/auth\/client$/, replacement: mock("auth-client.ts") },
        { find: /^@\//, replacement: `${root}/` },
      ],
    };
    return config;
  },
};

export default config;
