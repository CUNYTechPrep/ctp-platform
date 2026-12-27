import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

const PROTECTED_CODE = "scripts/protected-code/**/*.test.mjs";

// Unit tests run in plain Node (lib/ and the page-error gate in scripts/). Keep them away from vite.config.ts, which loads
// the Cloudflare and vinext plugins for the app build.
export default defineConfig({
  // tsconfig.json leaves JSX as it is, for the app build. A test that loads a page needs it compiled.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    // Same "@/*" alias as tsconfig.json, so tests can import app code.
    alias: { "@/": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "node",
    // Gives the tests a database of their own, never the one in .env.
    globalSetup: "scripts/test-database/setup.ts",
    // The protected code check reads all of the app's code, which keeps the processor busy. It goes last,
    // because the tests with a database run out of time beside it.
    projects: [
      { extends: true, test: { name: "unit", include: ["lib/**/*.test.ts", "worker/**/*.test.ts", "scripts/**/*.test.mjs"], exclude: [...configDefaults.exclude, PROTECTED_CODE], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: "protected-code", include: [PROTECTED_CODE], sequence: { groupOrder: 1 } } },
    ],
  },
});
