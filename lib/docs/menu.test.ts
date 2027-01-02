import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { pageFrom, SYLLABUS } from "../class-docs/parts";
import { readDoc } from "../dev-help/text";
import { AUDIENCES, type Audience } from "./audience";
import { mayOpen, menuFor, onlyOpen, type DocsPageInfo } from "./menu";

const page = (url: string, audience: Audience): DocsPageInfo => ({ url, title: url, description: "", for: audience });
const pages = [page("/docs", "members"), page("/docs/homework", "homework"), page("/docs/invitations", "staff")];
const nodes = [{ type: "page", url: "/docs" }, { type: "separator", name: "Homework" }, { type: "page", url: "/docs/homework" }, { type: "separator", name: "CTP staff" }, { type: "page", url: "/docs/invitations" }];

describe("the help menu", () => {
  it("leaves out pages for other people, and their headings", () => {
    const menu = menuFor(nodes, pages, new Set<Audience>(["members", "homework"]));
    expect(menu.map(({ name, pages: shown }) => [name, shown.map(({ url }) => url)])).toEqual([[null, ["/docs"]], ["Homework", ["/docs/homework"]]]);
  });
  it("is empty for someone no page is for", () => {
    expect(menuFor(nodes, pages, new Set())).toEqual([]);
  });
  it("opens a page for the program only for them, and any other one for everyone", () => {
    const policies = page("/docs/class-policies", "program");
    const menu = (...mine: Audience[]) => menuFor([...nodes, { type: "page", url: policies.url }], [...pages, policies], new Set(mine));
    expect(mayOpen(policies, menu("members", "program"))).toBe(true);
    expect(mayOpen(policies, menu("members", "partners"))).toBe(false);
    expect(mayOpen(policies, null)).toBe(false);
    expect(mayOpen(pages[2]!, menu("members"))).toBe(true);
  });
  it("keeps search to the same pages, also for a heading inside one", () => {
    const menu = menuFor(nodes, pages, new Set<Audience>(["members"]));
    // A page can be for two kinds of reader.
    for (const mine of ["staff", "instructors", "reviewers"] as const) expect(menuFor([{ type: "page", url: "/docs/both" }], [{ url: "/docs/both", title: "Both", description: "", for: ["staff", "instructors"] }], new Set<Audience>([mine])).length).toBe(mine === "reviewers" ? 0 : 1);
    expect(onlyOpen([{ url: "/docs#start" }, { url: "/docs/invitations#csv" }, { url: "/docs/homework" }], menu)).toEqual([{ url: "/docs#start" }]);
  });
});

describe("the help pages", () => {
  const folder = "content/docs";
  const files = readdirSync(folder).filter((file) => file.endsWith(".mdx"));
  const text = new Map(files.map((file) => [file.replace(/\.mdx$/, ""), readFileSync(`${folder}/${file}`, "utf8")]));
  const forOf = (name: string) => (/^for: \[?([\w, ]+)\]?$/m.exec(text.get(name) ?? "")?.[1]?.split(", ") ?? []) as Audience[];
  /** Everyone the first is for, the second is for too. Staff without a section don't have the homework pages in their menu, but a link to one opens for them. A fellow who was dropped keeps those, and the program's pages don't open for them anymore, so no homework page links to one. */
  const covers: Record<Audience, Audience[]> = { members: ["members"], program: ["members", "program", "homework"], homework: ["members", "homework"], reviewers: ["members", "program", "homework", "reviewers"], instructors: [...AUDIENCES].filter((one) => one !== "staff" && one !== "partners"), partners: ["members", "partners"], staff: ["members", "program", "staff"] };

  it("are all in the menu", () => {
    const { pages: listed } = JSON.parse(readFileSync(`${folder}/meta.json`, "utf8")) as { pages: string[] };
    expect(listed.filter((name) => !name.startsWith("---")).sort()).toEqual([...text.keys()].sort());
  });
  it.each([...text.keys()])("%s links only to pages in its readers' menu", (name) => {
    const mine = forOf(name);
    expect(mine).not.toEqual([]);
    for (const [, target] of text.get(name)!.matchAll(/\]\(\/docs\/?([\w-]*)/g)) {
      const theirs = forOf(target || "index");
      for (const one of mine) expect(theirs.some((audience) => covers[one].includes(audience)), `${name} links to ${target}, for ${one}`).toBe(true);
    }
  });

  /** The headings of the page at this address, and "" for its top. Undefined when there's no page. */
  function partsAt(path: string): string[] | undefined {
    const [, kind, name = ""] = /^\/(docs|dev-help|class-docs)\/([\w-]+)$/.exec(path) ?? [];
    const file = kind === "docs" ? text.get(name) : kind === "dev-help" && existsSync(`docs/${name}.md`) ? readFileSync(`docs/${name}.md`, "utf8") : undefined;
    if (file !== undefined) return readDoc(file).parts.map(({ id }) => id);
    // The syllabus and the class docs have no parts to link to.
    return path === SYLLABUS || (kind === "class-docs" && pageFrom(name)) ? [""] : undefined;
  }

  // A rule lives on the page that explains it, so the policies never say one that's nowhere else.
  it.each(["policies", "class-policies", "ai-policies"])("%s has a link on each line, to a part that's there", (name) => {
    const rules = text.get(name)!.split("\n").filter((line) => line.startsWith("- "));
    expect(rules.length).toBeGreaterThan(4);
    for (const rule of rules) {
      const [, path = "", part = ""] = /\]\((\/[^)#?]*)[^)#]*#?([^)]*)\)$/.exec(rule) ?? [];
      expect(partsAt(path) ?? [], rule).toContain(part);
    }
  });
});
