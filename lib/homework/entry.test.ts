import { expect, it } from "vitest";

import { safeLink, unfinishedEntry } from "./entry";

it("only makes a link of a web address", () => {
  expect(safeLink(" https://github.com/a/b/pull/7 ")).toBe("https://github.com/a/b/pull/7");
  for (const text of ["", "github.com/a", "http://github.com/a", "javascript:alert(1)", "data:text/html,hi", "https://localhost/a", "https://me:secret@example.com"]) expect(safeLink(text)).toBeNull();
});

it("wants the lines and a link", () => {
  expect(unfinishedEntry({ body: " ", link: "https://example.com/1" })).toContain("lines");
  expect(unfinishedEntry({ body: "I fixed it.", link: "soon" })).toContain("link");
  expect(unfinishedEntry({ body: "I fixed it.", link: "https://example.com/1" })).toBeNull();
});
