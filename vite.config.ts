import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { fumadocsMdx } from "fumadocs-mdx/vite";

import { developmentHelp } from "./scripts/dev-help/plugin";
import { routes } from "./scripts/routes/plugin";
import { runnerAssets } from "./scripts/runner-assets/plugin";
import { stories } from "./scripts/stories/plugin";

// vinext provides the Next.js App Router API on Vite. The cloudflare() plugin
// runs the RSC and SSR environments inside workerd, so the build output is a
// Cloudflare Worker (see wrangler.jsonc and dist/server/wrangler.json).
export default defineConfig({
  plugins: [
    developmentHelp(),
    stories(),
    routes(),
    tailwindcss(),
    fumadocsMdx(),
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
    runnerAssets(),
  ],
});
