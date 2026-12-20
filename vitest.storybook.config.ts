import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { playwright } from "@vitest/browser-playwright";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { defineConfig } from "vitest/config";

// Story tests: every story runs as a test in Chromium (Vitest browser mode, Playwright provider).
// There is one project per theme. Each story runs in both, so a dark-mode violation fails CI.
// Unit tests (lib/, scripts/) keep their own config in vitest.config.ts.
const configDir = resolve(dirname(fileURLToPath(import.meta.url)), ".storybook");

async function themeProject(theme: "light" | "dark") {
  return {
    name: `stories-${theme}`,
    plugins: await storybookTest({ configDir, initialGlobals: { theme } }),
    // tsconfig keeps jsx "preserve" for Next; Vitest must compile JSX itself.
    oxc: { jsx: { runtime: "automatic" as const } },
    test: {
      name: `stories-${theme}`,
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: "chromium" as const }],
      },
    },
  };
}

export default defineConfig({
  test: {
    projects: [await themeProject("light"), await themeProject("dark")],
  },
});
