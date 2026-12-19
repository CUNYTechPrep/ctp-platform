import { defineConfig } from "vitest/config";

// Unit tests run in plain Node. Keep them away from vite.config.ts, which loads
// the Cloudflare and vinext plugins for the app build.
export default defineConfig({
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts"],
  },
});
