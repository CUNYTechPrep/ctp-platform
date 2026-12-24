import { expect, it } from "vitest";

import { claimsSchema, isEmptyEntry, namedKudos, NO_CLAIMS, safeLink, toClaims, unfinishedEntry, type Claim, type Claims, type Kudos } from "./entry";

const LINK = "https://example.com/1";
const claim: Claim = { level: "FE2", text: "I fixed it.", link: LINK, claiming: true };
const sam = { who: "Sam", how: "Showed me how to read the logs." };
const full: Claims = { technical: claim, ownership: claim, collaboration: claim, kudos: { noOne: false, people: [sam] } };

it("only makes a link of a web address", () => {
  expect(safeLink(" https://github.com/a/b/pull/7 ")).toBe("https://github.com/a/b/pull/7");
  for (const text of ["", "github.com/a", "http://github.com/a", "javascript:alert(1)", "data:text/html,hi", "https://localhost/a", "https://me:secret@example.com"]) expect(safeLink(text)).toBeNull();
});

it("needs something for each dimension, and a level and a link for each claim", () => {
  expect(unfinishedEntry(full)).toBeNull();
  expect(unfinishedEntry({ ...full, ownership: { ...claim, text: " " } })).toMatch(/^Ownership is still empty/);
  expect(unfinishedEntry({ ...full, technical: { ...claim, level: null } })).toMatch(/level that your Technical claim shows/);
  expect(unfinishedEntry({ ...full, collaboration: { ...claim, link: "soon" } })).toMatch(/^Collaboration needs a link/);
});

it("needs no level or link where they aren't going for a move, but not a broken one either", () => {
  const next: Claim = { level: null, text: "I paired twice. Next I'm leading a review.", link: "", claiming: false };
  expect(unfinishedEntry({ ...full, collaboration: next })).toBeNull();
  expect(unfinishedEntry({ ...full, collaboration: { ...next, link: "soon" } })).toMatch(/needs a link/);
});

it("asks who helped them, and takes no one for an answer", () => {
  const missing = (people: Kudos["people"], noOne = false) => unfinishedEntry({ ...full, kudos: { noOne, people } });
  expect(missing([])).toMatch(/or tick “No one this week”/);
  expect(missing([], true)).toBeNull();
  expect(missing([sam, { who: "Theo", how: "Paired with me." }, { who: " ", how: "" }])).toBeNull();
  expect(missing([sam, { who: "Theo", how: "" }])).toBe("Say how Theo helped you.");
  expect(missing([{ who: "", how: "Paired with me." }])).toMatch(/no name yet/);
  expect(namedKudos({ noOne: false, people: [{ who: "", how: " " }, sam] })).toEqual([sam]);
  // It can't say both.
  expect(claimsSchema.safeParse({ ...full, kudos: { noOne: true, people: [sam] } }).success).toBe(false);
});

it("isn't empty once there's an answer to any part of it", () => {
  expect(isEmptyEntry({ ...NO_CLAIMS, kudos: { noOne: false, people: [{ who: "", how: "" }] } })).toBe(true);
  expect(isEmptyEntry({ ...NO_CLAIMS, kudos: { noOne: true, people: [] } })).toBe(false);
  expect(isEmptyEntry({ ...NO_CLAIMS, kudos: full.kudos })).toBe(false);
});

it("starts empty when nothing is saved", () => {
  expect(toClaims(null)).toEqual(NO_CLAIMS);
  expect(toClaims(full)).toEqual(full);
});
