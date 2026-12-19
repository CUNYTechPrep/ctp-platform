import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

// vinext provides the Next.js App Router API on Vite. The cloudflare() plugin
// runs the RSC and SSR environments inside workerd, so the build output is a
// Cloudflare Worker (see wrangler.jsonc and dist/server/wrangler.json).
export default defineConfig({
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
