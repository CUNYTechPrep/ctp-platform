import { expect, it } from "vitest";

import type { Claim } from "../homework/entry";
import { answeredVersion, asksForMore, claimHistory, sameClaim } from "./claim-history";
import type { Round } from "./evidence";

const claim = (text: string): Claim => ({ text, link: "" });
const round = (text: string | null, day: number, more: Partial<Round> = {}): Round => ({ claim: text === null ? null : claim(text), accepted: false, notYet: false, level: null, note: "", at: `2027-03-0${day}T15:00:00.000Z`, resentAt: null, ...more });
const inShort = (steps: ReturnType<typeof claimHistory>) => steps.map((step) => (step.is === "sent" ? [step.first ? "first" : "again", step.claim?.text ?? null, step.at?.slice(8, 10) ?? null] : [step.accepted ? "accepted" : step.notYet ? "not yet" : "note", step.note]));
const submittedAt = "2027-03-04T15:00:00.000Z";

it("has every version someone answered and every answer, in order", () => {
  const rounds = [round("I reviewed it.", 8, { notYet: true, note: "Link it.", resentAt: "2027-03-09T15:00:00.000Z" }), round("I caught a bug.", 9, { accepted: true, level: 3 })];
  expect(inShort(claimHistory({ claim: claim("I caught a bug."), rounds, submittedAt }))).toEqual([["first", "I reviewed it.", "04"], ["not yet", "Link it."], ["again", "I caught a bug.", "09"], ["accepted", ""]]);
  // What waits for another look is at the end.
  expect(inShort(claimHistory({ claim: claim("I caught two."), rounds: rounds.slice(0, 1), submittedAt })).at(-1)).toEqual(["again", "I caught two.", "09"]);
  expect(inShort(claimHistory({ claim: claim("I reviewed it."), rounds: [], submittedAt }))).toEqual([["first", "I reviewed it.", "04"]]);
});

it("doesn't repeat words that didn't change, and says when we don't have them", () => {
  const twice = [round("I reviewed it.", 8, { note: "Nice." }), round("I reviewed it.", 9, { accepted: true })];
  expect(inShort(claimHistory({ claim: claim("I reviewed it."), rounds: twice, submittedAt }))).toEqual([["first", "I reviewed it.", "04"], ["note", "Nice."], ["accepted", ""]]);
  expect(inShort(claimHistory({ claim: claim("Now."), rounds: [round(null, 8, { note: "From before." })], submittedAt }))).toEqual([["first", null, "04"], ["note", "From before."], ["again", "Now.", null]]);
});

it("knows which version got the last answer, and when it was sent", () => {
  const rounds = [round("One", 8, { resentAt: "2027-03-09T15:00:00.000Z" }), round("Two", 9)];
  expect(answeredVersion(rounds, submittedAt)).toEqual({ claim: claim("Two"), at: "2027-03-09T15:00:00.000Z", first: false });
  expect(answeredVersion(rounds.slice(0, 1), submittedAt)).toEqual({ claim: claim("One"), at: submittedAt, first: true });
  expect(answeredVersion([], submittedAt)).toBeNull();
  // Two answers to the same words, on the first version and on a later one.
  expect(answeredVersion([round("One", 8), round("One", 9)], submittedAt)).toEqual({ claim: claim("One"), at: submittedAt, first: true });
  expect(answeredVersion([...rounds, round("Two", 9)], submittedAt)).toEqual({ claim: claim("Two"), at: "2027-03-09T15:00:00.000Z", first: false });
  // They changed it before it was due, and we don't know when.
  expect(answeredVersion([round("One", 8), round("Two", 9)], submittedAt)).toEqual({ claim: claim("Two"), at: null, first: false });
});

it("waits for the fellow only after a “not yet” they haven't answered", () => {
  const feedback = { accepted: false, notYet: true, level: null, note: "Link it.", at: submittedAt, changed: false };
  expect(asksForMore({ words: "", feedback })).toBe(true);
  expect(asksForMore({ words: "", feedback: { ...feedback, changed: true } })).toBe(false);
  expect(asksForMore({ words: "", feedback: { ...feedback, notYet: false } })).toBe(false);
  expect(asksForMore({ words: "", feedback: null })).toBe(false);
});

it("compares what a claim says, with the turns they picked", () => {
  const turns: Claim = { text: "a", link: "", picked: [{ from: "session", turns: [{ who: "You", text: "Why?" }] }] };
  expect(sameClaim(turns, { ...turns, turns: "" })).toBe(true);
  expect(sameClaim(turns, { text: "a", link: "" })).toBe(false);
});
