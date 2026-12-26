import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { AUDIENCES, type Audience } from "./audience";
import { menuFor, onlyOpen, type DocsPageInfo } from "./menu";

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
  it("keeps search to the same pages, also for a heading inside one", () => {
    const menu = menuFor(nodes, pages, new Set<Audience>(["members"]));
    expect(onlyOpen([{ url: "/docs#start" }, { url: "/docs/invitations#csv" }, { url: "/docs/homework" }], menu)).toEqual([{ url: "/docs#start" }]);
  });
});

describe("the help pages", () => {
  const folder = "content/docs";
  const files = readdirSync(folder).filter((file) => file.endsWith(".mdx"));
  const text = new Map(files.map((file) => [file.replace(/\.mdx$/, ""), readFileSync(`${folder}/${file}`, "utf8")]));
  const forOf = (name: string) => /^for: (\w+)$/m.exec(text.get(name) ?? "")?.[1] as Audience | undefined;
  /** Everyone the first is for, the second is for too. */
  const covers: Record<Audience, Audience[]> = { members: ["members"], homework: ["members", "homework"], reviewers: ["members", "homework", "reviewers"], instructors: [...AUDIENCES].filter((one) => one !== "staff" && one !== "program" && one !== "partners"), partners: ["members", "partners"], staff: ["members", "staff"], program: ["members", "program"] };

  it("are all in the menu", () => {
    const { pages: listed } = JSON.parse(readFileSync(`${folder}/meta.json`, "utf8")) as { pages: string[] };
    expect(listed.filter((name) => !name.startsWith("---")).sort()).toEqual([...text.keys()].sort());
  });
  it.each([...text.keys()])("%s links only to pages in its readers' menu", (name) => {
    const mine = forOf(name);
    expect(mine).toBeDefined();
    for (const [, target] of text.get(name)!.matchAll(/\]\(\/docs\/?([\w-]*)/g)) {
      const theirs = forOf(target || "index");
      expect(theirs, `${name} links to ${target}`).toBeDefined();
      expect(covers[mine!]).toContain(theirs);
    }
  });
});
