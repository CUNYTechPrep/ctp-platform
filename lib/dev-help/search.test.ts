import { describe, expect, it } from "vitest";

import { DEV_PAGES } from "./pages";
import { searchPages } from "./search";
import { readDoc } from "./text";

const page = (url: string, markdown: string) => ({ url, ...readDoc(markdown) });
const pages = [
  page("/a", "# Events\n\nA token is counted here.\n\n## Names\n\nThree parts."),
  page("/b", "# Tokens\n\nWhat a token costs.\n\n## Token limits\n\nOne for each key, and `the limit` is per day."),
];

describe("the search of the development help", () => {
  it("has pages with the word in the title first, then where it is", () => {
    expect(searchPages(pages, "TOKEN", 12).map(({ url, type }) => [url, type])).toEqual([["/b", "page"], ["/b#token-limits", "heading"], ["/b", "text"], ["/a", "page"], ["/a", "text"]]);
  });

  it("needs all of the words, wherever they are on the page", () => {
    expect(searchPages(pages, "names token", 12).map(({ url }) => url)).toEqual(["/a", "/a#names", "/a"]);
    expect(searchPages(pages, "names unicorn", 12)).toEqual([]);
    expect(searchPages(pages, "  ", 12)).toEqual([]);
  });

  it("shows a text without its marks, cut around the word", () => {
    expect(searchPages(pages, "limit is", 12).find(({ type }) => type === "text")?.content).toBe("One for each key, and the limit is per day.");
    const long = [page("/c", `# Long\n\n${"before ".repeat(40)}needle ${"after ".repeat(60)}`)];
    const { content } = searchPages(long, "needle", 12)[1]!;
    expect(content).toMatch(/^…before .*needle after.*…$/);
    expect(content.length).toBeLessThan(170);
  });

  it("finds something in the real docs, and no more than asked", () => {
    const found = searchPages(DEV_PAGES, "token", 12);
    expect(found).toHaveLength(12);
    expect(new Set(found.map(({ id }) => id)).size).toBe(12);
  });
});
