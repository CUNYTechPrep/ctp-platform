import { expect, it } from "vitest";

import { claimsSchema, isEmptyEntry, kudoSentence, isWorkLink, MAX_TURNS_CHARS, namedKudos, NO_CLAIMS, safeClaims, safeLink, toClaims, unfinishedEntry, workLink, type Claim, type Claims, type Kudos } from "./entry";
import { unfinishedPull } from "./pull-link";

const LINK = "https://example.com/1";
const claim: Claim = { text: "I fixed it.", link: LINK };
const sam = { who: "Sam", helpedWith: "reading the logs", now: "I check them first" };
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
  expect(missing([])).toMatch(/or pick “No one this week”/);
  expect(missing([], true)).toBeNull();
  expect(missing([sam, { ...sam, who: "Theo" }, { who: " ", helpedWith: "", now: "" }])).toBeNull();
  expect(missing([sam, { ...sam, who: "Theo", helpedWith: "" }])).toBe("Say what Theo helped you with.");
  expect(missing([{ ...sam, now: " " }])).toBe("Say what's different now that Sam helped you.");
  expect(missing([{ ...sam, who: "" }])).toMatch(/no name yet/);
  expect(namedKudos({ noOne: false, people: [{ who: "", helpedWith: " ", now: "" }, sam] })).toEqual([sam]);
  // It can't say both.
  expect(claimsSchema.safeParse({ ...full, kudos: { noOne: true, people: [sam] } }).success).toBe(false);
});

it("reads as one sentence, with a line for a blank and one period", () => {
  expect(kudoSentence(sam)).toBe("Sam helped me with reading the logs, and now I check them first.");
  expect(kudoSentence({ who: "Sam ", helpedWith: "my demo.", now: "it works!" })).toBe("Sam helped me with my demo, and now it works!");
  expect(kudoSentence({ who: "Sam", helpedWith: "", now: "" })).toBe("Sam helped me with ___, and now ___.");
});

it("isn't empty once there's an answer to any part of it", () => {
  expect(isEmptyEntry({ ...NO_CLAIMS, kudos: { noOne: false, people: [{ who: "", helpedWith: "", now: "" }] } })).toBe(true);
  expect(isEmptyEntry({ ...NO_CLAIMS, kudos: { noOne: true, people: [] } })).toBe(false);
  expect(isEmptyEntry({ ...NO_CLAIMS, kudos: full.kudos })).toBe(false);
});

it("starts empty when nothing is saved", () => {
  expect(toClaims(null)).toEqual(NO_CLAIMS);
  expect(toClaims(full)).toEqual(full);
});

it("reads an entry from before kudos were a sentence, and one bad part doesn't blank the others", () => {
  const before = { ...full, kudos: { noOne: false, people: [{ who: "Sam", how: "She read the logs with me." }] } };
  expect(toClaims(before)).toEqual({ ...full, kudos: { noOne: false, people: [{ who: "Sam", helpedWith: "She read the logs with me.", now: "" }] } });
  expect(toClaims({ ...full, kudos: { noOne: false, people: [sam, { who: 3 }, "?"] } })).toEqual({ ...full, kudos: { noOne: false, people: [sam] } });
  expect(toClaims({ ...full, execution: "?" })).toEqual({ ...full, execution: NO_CLAIMS.execution });
  expect(toClaims({ kudos: { noOne: true, people: [] } })).toEqual({ ...NO_CLAIMS, kudos: { noOne: true, people: [] } });
});

it("keeps the turns they picked, without keys, and nothing about which chat it was", () => {
  const picked = [{ from: "interview" as const, turns: [{ who: "You" as const, text: "my password: hunter2" }, { who: "Interviewer" as const, text: "Why?", gap: true as const }, { who: "You" as const, text: " \0 " }] }];
  const saved = safeClaims({ ...full, agents: { text: "I asked.", link: "", picked } });
  expect(saved.agents.picked).toEqual([{ from: "interview", turns: [{ who: "You", text: "my password: [hidden]" }, { who: "Interviewer", text: "Why?", gap: true }] }]);
  expect(toClaims(saved)).toEqual(saved);
  expect(isEmptyEntry({ ...NO_CLAIMS, agents: { text: "", link: "", picked: saved.agents.picked } })).toBe(false);
  expect(claimsSchema.safeParse({ ...full, agents: { text: "", link: "", picked: [{ ...picked[0], itemId: "a" }] } }).success).toBe(false);
});

it("takes no more turns than fit, pasted and picked together, and still reads an entry that has more", () => {
  const long = { text: "I asked.", link: "", turns: "a".repeat(MAX_TURNS_CHARS), picked: [{ from: "session" as const, turns: [{ who: "Agent" as const, text: "b" }] }] };
  expect(claimsSchema.safeParse({ ...full, agents: long }).success).toBe(false);
  expect(toClaims({ ...full, agents: long }).agents).toEqual(long);
});

it("links homework they turned in here, and only that page", () => {
  expect(safeLink(workLink("abc-1"))).toBe("/homework/review/abc-1");
  for (const text of ["/admin", "//evil.example/homework/review/a", "/homework/review/a/../../admin", "/homework/review/a?x=1"]) expect(isWorkLink(text) || safeLink(text) !== null).toBe(false);
  expect(unfinishedEntry({ ...full, execution: { text: "I did it.", link: workLink("abc") } })).toBeNull();
  // A part of an Interview Prep Task is turned in as the link to its pull request.
  expect(unfinishedPull(workLink("abc"))).not.toBeNull();
});
