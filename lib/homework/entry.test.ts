import { expect, it } from "vitest";

import { NO_CLAIMS, safeLink, toClaims, unfinishedEntry, type Claims } from "./entry";

const LINK = "https://example.com/1";
const claim = { text: "I fixed it.", link: LINK, claiming: true };
const full: Claims = { technical: claim, ownership: claim, collaboration: claim };

it("only makes a link of a web address", () => {
  expect(safeLink(" https://github.com/a/b/pull/7 ")).toBe("https://github.com/a/b/pull/7");
  for (const text of ["", "github.com/a", "http://github.com/a", "javascript:alert(1)", "data:text/html,hi", "https://localhost/a", "https://me:secret@example.com"]) expect(safeLink(text)).toBeNull();
});

it("needs something for each dimension, and a link for each claim", () => {
  expect(unfinishedEntry(full)).toBeNull();
  expect(unfinishedEntry({ ...full, ownership: { ...claim, text: " " } })).toMatch(/^Ownership is still empty/);
  expect(unfinishedEntry({ ...full, collaboration: { ...claim, link: "soon" } })).toMatch(/^Collaboration needs a link/);
});

it("needs no link where they aren't going for a move, but not a broken one either", () => {
  const next = { text: "I paired twice. Next I'm leading a review.", link: "", claiming: false };
  expect(unfinishedEntry({ ...full, collaboration: next })).toBeNull();
  expect(unfinishedEntry({ ...full, collaboration: { ...next, link: "soon" } })).toMatch(/needs a link/);
});

it("starts empty when nothing is saved", () => {
  expect(toClaims(null)).toEqual(NO_CLAIMS);
  expect(toClaims(full)).toEqual(full);
});
