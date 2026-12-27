import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import { developmentHelp, isDevOnly, isDevPage, isDevRoute, repoPath } from "./plugin";

const root = process.cwd();
const files = ["app", "components", "lib"].flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((file) => `${dir}/${file}`)).filter((file) => /\.tsx?$/.test(file));
type Hook = (this: unknown, ...args: unknown[]) => unknown;
const hooks = (deployed: boolean) => developmentHelp({ deployed }) as unknown as { load: Hook; generateBundle: Hook };

describe("a build for a deployed platform", () => {
  it("has a page that isn't there for each page and route of the development help", () => {
    const { load } = hooks(true);
    const replaced = files.filter((file) => load.call({}, `${root}/${file}`) !== null).sort();
    expect(replaced).toEqual(["app/api/dev-help-search/route.ts", "app/design-system/code-runner/checks/page.tsx", "app/design-system/code-runner/page.tsx", "app/dev-help/[[...slug]]/page.tsx"]);
    expect(load.call({}, `${root}/app/dev-help/[[...slug]]/page.tsx`)).toContain("notFound()");
    expect(hooks(false).load.call({}, `${root}/app/dev-help/[[...slug]]/page.tsx`)).toBeNull();
  });

  it("stops when a dev doc, a design system page or a story is in it", () => {
    const bundle = (...ids: string[]) => ({ "a.js": { type: "chunk", moduleIds: ids.map((id) => `${root}/${id}`) } });
    const error = vi.fn();
    for (const id of ["docs/local.md?raw", "content/dev-help/design/basics.mdx", "components/ui/button.stories.tsx", "lib/dev-help/pages.ts"]) hooks(true).generateBundle.call({ error }, {}, bundle("app/page.tsx", id));
    expect(error).toHaveBeenCalledTimes(4);
    hooks(true).generateBundle.call({ error }, {}, bundle("app/page.tsx", "content/docs/index.mdx", "node_modules/x/docs/a.md"));
    hooks(false).generateBundle.call({ error }, {}, bundle("docs/local.md?raw"));
    expect(error).toHaveBeenCalledTimes(4);
  });

  // Anything else that imports these would stop the build for staging, long after the PR.
  it("has nothing else that imports the development help", () => {
    const others = files.filter((file) => !isDevPage(file) && !isDevRoute(file) && !isDevOnly(file) && !/\.test\.tsx?$/.test(file) && /from "(@\/|\.\.?\/).*dev-help\//.test(readFileSync(file, "utf8")));
    expect(others).toEqual([]);
  });

  it("knows a file of ours from any other", () => {
    expect(repoPath(`${root}/docs/a.md?raw`)).toBe("docs/a.md");
    for (const id of [`${root}/node_modules/a/docs/b.md`, "/somewhere/docs/a.md", "virtual:docs/a"]) expect(repoPath(id), id).toBeNull();
  });
});
