import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests run in plain Node (lib/ and the page-error gate in scripts/). Keep them away from vite.config.ts, which loads
// the Cloudflare and vinext plugins for the app build.
export default defineConfig({
  resolve: {
    // Same "@/*" alias as tsconfig.json, so tests can import app code.
    alias: { "@/": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts", "scripts/**/*.test.mjs"],
  },
});
