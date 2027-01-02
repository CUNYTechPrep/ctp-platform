import { existsSync, readdirSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { describe, expect, it } from "vitest";

import { linkFrom } from "./links";
import { devMenu, recordsOf } from "./menu";
import { DEV_MENU, DEV_PAGES, findPage } from "./pages";
import { readDoc } from "./text";

describe("docs", () => {
  // They're most of a megabyte of text.
  it("is only in its own pages and its own search", () => {
    const files = ["app", "components", "lib"].flatMap((dir) => readdirSync(dir, { recursive: true, encoding: "utf8" }).map((file) => `${dir}/${file}`)).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
    // However a file names it: from the top, or from where it is itself.
    const named = (file: string) => [...readFileSync(file, "utf8").matchAll(/(?:from|import\()\s*"([^"]+)"/g)].map(([, name]) => (name!.startsWith("@/") ? name!.slice(2) : name!.startsWith(".") ? posix.join(posix.dirname(file), name!) : name!));
    expect(files.filter((file) => named(file).includes("lib/dev-help/pages")).sort()).toEqual(["app/api/dev-help-search/route.ts", "app/dev-help/[[...slug]]/page.tsx"]);
  });

  it("has every file in docs/ and every design system page, each with a title and an address of its own", () => {
    const files = [...readdirSync("docs", { recursive: true, encoding: "utf8" }).map((file) => `docs/${file}`), ...readdirSync("content/dev-help/design").map((file) => `content/dev-help/design/${file}`)].filter((file) => /\.mdx?$/.test(file));
    expect(DEV_PAGES.map(({ file }) => file).sort()).toEqual(files.sort());
    expect(new Set(DEV_PAGES.map(({ url }) => url)).size).toBe(files.length);
    expect(DEV_PAGES.filter(({ title }) => title === "No title")).toEqual([]);
    expect(findPage(["design"])?.title).toBe("Design system");
    expect(findPage(["design", "basics"])?.title).toBe("Basics");
    expect(findPage(["local"])?.file).toBe("docs/local.md");
    expect(findPage(["adr"])?.file).toBe("docs/adr/README.md");
    expect(findPage(["nothing"])).toBeUndefined();
  });

  it("has every page in the menu, and the decision records behind one of them", () => {
    const listed = DEV_MENU.flatMap(({ pages }) => pages.map(({ url }) => url));
    expect(DEV_PAGES.filter(({ url }) => !listed.includes(url) && !url.startsWith("/dev-help/adr/"))).toEqual([]);
    expect(new Set(listed).size).toBe(listed.length);
    // A new doc is there before anyone gives it a place.
    expect(devMenu([{ url: "/dev-help/brand-new", title: "Brand new" }])).toEqual([{ name: "More", pages: [{ url: "/dev-help/brand-new", title: "Brand new", description: "" }] }]);
  });

  it("lists the decision records, the newest first, with where they stand", () => {
    const records = recordsOf(DEV_PAGES);
    expect(records).toHaveLength(readdirSync("docs/adr").filter((file) => /^\d{4}-/.test(file)).length);
    expect(records.map(({ date }) => date)).toEqual(records.map(({ date }) => date).sort().reverse());
    expect(records.filter(({ status }) => !/^(Proposed|Accepted|Superseded|Rejected|Deprecated)$/.test(status))).toEqual([]);
  });

  it("has only links to pages, headings and files that are there", () => {
    // The template is a form to fill in. The design system pages are written for the app, so their links are app addresses already.
    const wrong = DEV_PAGES.filter(({ file }) => file !== "docs/adr/template.md").flatMap(({ file, url, text }) =>
      [...text.replace(/```[\s\S]*?```/g, "").replace(/`[^`\n]*`/g, "").matchAll(/\]\(([^)\s]+)\)/g)].flatMap(([, href]) => {
        const [path, id] = (href!.startsWith("/") ? href! : linkFrom(file, href!)).split("#");
        if (path!.startsWith("https://github.com/CUNYTechPrep/ctp-platform/")) {
          const local = path!.replace(/^.*\/(?:blob|tree)\/main\//, "");
          return existsSync(local) ? [] : [`${file}: ${href}`];
        }
        if (path !== "" && !path!.startsWith("/dev-help")) return [];
        const page = DEV_PAGES.find((one) => one.url === (path || url));
        return page && (!id || page.parts.some((part) => part.id === id)) ? [] : [`${file}: ${href}`];
      }),
    );
    expect(wrong).toEqual([]);
  });
});

describe("linkFrom", () => {
  it.each([
    ["docs/homework.md", "adr/2026-12-22-x.md#why", "/dev-help/adr/2026-12-22-x#why"],
    ["docs/adr/2026-12-22-x.md", "../auth.md", "/dev-help/auth"],
    ["docs/adr/2026-12-22-x.md", "README.md", "/dev-help/adr"],
    ["docs/homework.md", "#files", "#files"],
    ["docs/homework.md", "../CLAUDE.md", "https://github.com/CUNYTechPrep/ctp-platform/blob/main/CLAUDE.md"],
    ["docs/homework.md", "../lib/ai", "https://github.com/CUNYTechPrep/ctp-platform/tree/main/lib/ai"],
    ["docs/homework.md", "https://example.com/a.md", "https://example.com/a.md"],
    ["docs/homework.md", "//example.com/a", "//example.com/a"],
    ["docs/homework.md", "../../../etc/passwd", "../../../etc/passwd"],
  ])("%s: %s", (file, href, address) => expect(linkFrom(file, href)).toBe(address));
});

describe("readDoc", () => {
  it("takes the title from the first heading, and counts it like GitHub does", () => {
    const { title, body, parts } = readDoc("# The `x` page\n\nHello.\n\n## Setup\n\nOne\n\n```bash\n## not a heading\n```\n\n### Setup\n\n## The [x](y) page\n");
    expect([title, body.startsWith("Hello.")]).toEqual(["The x page", true]);
    expect(parts.map(({ id }) => id)).toEqual(["", "setup", "setup-1", "the-x-page-1"]);
    expect(parts[1]!.text).toContain("## not a heading");
  });
  it("reads the settings of a design system page", () => {
    expect(readDoc("---\ntitle: Basics\ndescription: Small parts.\n---\n\n## Button\n")).toMatchObject({ title: "Basics", description: "Small parts.", body: "## Button" });
  });
});
