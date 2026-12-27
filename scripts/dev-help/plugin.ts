// Vite plugin that keeps the development help out of a deployed platform.
//
// The development help is for whoever runs the platform on their own computer
// (docs/help-pages.md). A build for staging, a preview or production has
// CLOUDFLARE_ENV set. In such a build each page and route of the development help is
// replaced by one that only answers "not found", so nothing imports the dev docs, the
// design system pages or the stories any more. The build stops if one is in it anyway.
//
// The pages check at run time too (requireDevelopmentHelp in lib/auth/program.ts),
// also in a build that was made for a computer and deployed by hand.

import { relative } from "node:path";
import { fileURLToPath } from "node:url";

import type { Plugin } from "vite";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));

/** The path of a module from the root of the repo, or null for one that isn't a file of ours. */
export function repoPath(id: string): string | null {
  const path = relative(ROOT, id.split("?")[0]!.replace(/^\0/, "")).replaceAll("\\", "/");
  return path === "" || path.startsWith("../") || path.includes(":") || path.startsWith("node_modules/") ? null : path;
}

export const isDevPage = (path: string) => /^app\/(dev-help|design-system)\/(.+\/)?page\.tsx$/.test(path);
export const isDevRoute = (path: string) => path === "app/api/dev-help-search/route.ts";

/** What a deployed platform never has. */
export const isDevOnly = (path: string) => /^(docs|content\/dev-help|lib\/dev-help|components\/dev-help)\//.test(path) || path.endsWith(".stories.tsx");

export const CLOSED_PAGE = `import { notFound } from "next/navigation";
export const dynamic = "force-dynamic";
export default function NotHere() {
  notFound();
}
`;
export const CLOSED_ROUTE = `import { errorResponse } from "@/lib/api/respond";
export const dynamic = "force-dynamic";
export const GET = () => errorResponse(404, "not_found", "Not found.");
`;

export function developmentHelp({ deployed = Boolean(process.env.CLOUDFLARE_ENV) } = {}): Plugin {
  return {
    name: "ctp:development-help",
    enforce: "pre",
    load(id) {
      const path = deployed ? repoPath(id) : null;
      if (path === null) return null;
      if (isDevPage(path)) return CLOSED_PAGE;
      return isDevRoute(path) ? CLOSED_ROUTE : null;
    },
    generateBundle(_options, bundle) {
      if (!deployed) return;
      const modules = Object.values(bundle).flatMap((file) => (file.type === "chunk" ? file.moduleIds : []));
      const found = modules.filter((id) => isDevOnly(repoPath(id) ?? ""));
      if (found.length > 0) this.error(`The development help is only for your own computer, and this build for ${process.env.CLOUDFLARE_ENV} has:\n${found.join("\n")}`);
    },
  };
}
