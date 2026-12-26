import { expect, it } from "vitest";

import { claimsSchema, isEmptyEntry, MAX_TURNS_CHARS, namedKudos, NO_CLAIMS, safeClaims, safeLink, toClaims, unfinishedEntry, type Claim, type Claims, type Kudos } from "./entry";

const LINK = "https://example.com/1";
const claim: Claim = { text: "I fixed it.", link: LINK };
const sam = { who: "Sam", how: "Showed me how to read the logs." };
const full: Claims = { agents: claim, execution: claim, ownership: claim, collaboration: claim, kudos: { noOne: false, people: [sam] } };

it("only makes a link of a web address", () => {
  expect(safeLink(" https://github.com/a/b/pull/7 ")).toBe("https://github.com/a/b/pull/7");
  for (const text of ["", "github.com/a", "http://github.com/a", "javascript:alert(1)", "data:text/html,hi", "https://localhost/a", "https://me:secret@example.com"]) expect(safeLink(text)).toBeNull();
});

it("needs something for each dimension, and no broken link", () => {
  expect(unfinishedEntry(full)).toBeNull();
  expect(unfinishedEntry({ ...full, ownership: { ...claim, text: " " } })).toMatch(/^Ownership is still empty/);
  expect(unfinishedEntry({ ...full, agents: { text: "", link: LINK } })).toMatch(/^Agents is still empty/);
  expect(unfinishedEntry({ ...full, collaboration: { ...claim, link: "soon" } })).toMatch(/^The link for Collaboration/);
});

it("takes what they did and what's next, with no link, where there's nothing strong to claim", () => {
  expect(unfinishedEntry({ ...full, collaboration: { text: "I paired twice. Next I'm leading a review.", link: " " } })).toBeNull();
});

it("takes turns from the agent log for Agents, and no one else", () => {
  const agents = { text: "I asked again.", link: "", turns: "You: Why?\n\nAgent: Because." };
  expect(toClaims({ ...full, agents }).agents).toEqual(agents);
  expect(unfinishedEntry({ ...full, agents })).toBeNull();
  expect(unfinishedEntry({ ...full, agents: { ...claim, link: "soon" } })).toBeNull();
  expect(isEmptyEntry({ ...NO_CLAIMS, agents: { text: "", link: "", turns: "You: Why?" } })).toBe(false);
  expect(claimsSchema.safeParse({ ...full, execution: agents }).success).toBe(false);
});

it("saves turns without keys, and never longer than it can read back", () => {
  const saved = (turns: string) => safeClaims({ ...full, agents: { text: "", link: "", turns } });
  expect(saved("You: my password: hunter2 and maya@example.com").agents.turns).toBe("You: my password: [hidden] and [email]");
  const long = saved("PORT=1\n".repeat(MAX_TURNS_CHARS / 7));
  expect(long.agents.turns).toHaveLength(MAX_TURNS_CHARS);
  // An emoji across the cut, and a zero character: the database takes neither.
  expect(saved(`${"a".repeat(MAX_TURNS_CHARS - 1)}🤖`).agents.turns).toBe(`${"a".repeat(MAX_TURNS_CHARS - 1)}…`);
  expect(saved("You:\0 ok 🤖").agents.turns).toBe("You: ok 🤖");
  expect(toClaims(long)).toEqual(long);
  expect(safeClaims(full)).toEqual(full);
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
