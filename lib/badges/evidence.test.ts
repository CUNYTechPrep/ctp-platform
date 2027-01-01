import { expect, it } from "vitest";

import { NO_CLAIMS } from "../homework/entry";
import { closedByMoving, feedbackSchema, kudosBySprint, NO_FEEDBACK, standingOf } from "./evidence";
import { feedbackOn, roundsOn, wordsOf } from "./feedback";
import type { CellState, WeekCount } from "./weeks";

const claims = { ...NO_CLAIMS, execution: { text: "I shipped it.", link: "https://example.com/pulls/1" } };

it("accepts only the words that were read", () => {
  const row = { part: "execution", accepted: true, notYet: false, level: 3, note: "Strong", words: wordsOf(claims, "execution"), at: new Date("2027-02-20T15:00:00Z") };
  expect(feedbackOn(claims, [row]).execution.feedback).toEqual({ accepted: true, notYet: false, level: 3, note: "Strong", at: "2027-02-20T15:00:00.000Z", changed: false });
  expect(feedbackOn(claims, [row]).agents.feedback).toBeNull();
  for (const execution of [{ ...claims.execution, text: "I didn't." }, { ...claims.execution, link: "https://example.com/pulls/2" }]) expect(feedbackOn({ ...claims, execution }, [row]).execution.feedback).toMatchObject({ accepted: false, level: null, changed: true });
});

it("goes by the newest answer, and keeps the ones before it with what they were about", () => {
  const first = { ...claims, execution: { text: "I shipped something.", link: "" } };
  const answer = { part: "execution", accepted: false, notYet: false, level: null, note: "", resentAt: null };
  const asked = { ...answer, notYet: true, note: "Link it.", words: wordsOf(first, "execution"), claim: first.execution, at: new Date("2027-02-20T15:00:00Z"), resentAt: new Date("2027-02-21T15:00:00Z") };
  // They sent it again, so it waits for another look and is still open.
  expect(feedbackOn(claims, [asked]).execution.feedback).toMatchObject({ accepted: false, notYet: true, note: "Link it.", changed: true });
  const accepted = { ...answer, accepted: true, level: 2, words: wordsOf(claims, "execution"), claim: claims.execution, at: new Date("2027-02-22T15:00:00Z") };
  // The database gives them in any order.
  const rows = [accepted, asked];
  expect(feedbackOn(claims, rows).execution.feedback).toEqual({ accepted: true, notYet: false, level: 2, note: "", at: "2027-02-22T15:00:00.000Z", changed: false });
  const rounds = roundsOn(claims, rows).execution;
  expect(rounds.map(({ claim, notYet, note, resentAt }) => [claim?.text, notYet, note, resentAt])).toEqual([["I shipped something.", true, "Link it.", "2027-02-21T15:00:00.000Z"], ["I shipped it.", false, "", null]]);
  expect(rounds[1]!.level).toBe(2);
  // An answer from before we kept the words has them only while nothing changed.
  expect(roundsOn(claims, [{ ...accepted, claim: null }]).execution[0]!.claim).toEqual(claims.execution);
  expect(roundsOn(first, [{ ...accepted, claim: null }]).execution[0]!.claim).toBeNull();
});

it("says how far the feedback on an entry is", () => {
  const one = (more = {}) => ({ words: "w", feedback: { accepted: true, notYet: false, level: 2 as const, note: "", at: "2027-02-20T15:00:00.000Z", changed: false, ...more } });
  expect(standingOf(NO_FEEDBACK)).toEqual({ is: "none" });
  expect(standingOf({ ...NO_FEEDBACK, agents: one(), execution: one({ accepted: false, note: "Link it" }) })).toEqual({ is: "given", accepted: 1, of: 4 });
  expect(standingOf({ ...NO_FEEDBACK, agents: one(), execution: one({ accepted: false, changed: true }) })).toEqual({ is: "changed" });
});

it("closes an open claim once they move up, until someone answers it again", () => {
  const [before, after] = ["2027-03-01T15:00:00.000Z", "2027-03-09T15:00:00.000Z"];
  const moved = new Date("2027-03-05T15:00:00.000Z");
  expect([closedByMoving({ notYet: true, at: before }, moved), closedByMoving({ notYet: true, at: after }, moved), closedByMoving({ notYet: true, at: before }, null), closedByMoving({ notYet: false, at: before }, moved), closedByMoving(null, moved)]).toEqual([true, false, false, false, false]);
});

it("counts picked turns as words", () => {
  const agents = (text: string) => ({ ...NO_CLAIMS, agents: { text: "A plan", link: "", picked: [{ from: "session" as const, turns: [{ who: "You" as const, text }] }] } });
  expect(wordsOf(agents("one"), "agents")).not.toBe(wordsOf(agents("two"), "agents"));
});

it("takes only parts of an entry", () => {
  const change = { submissionId: "a", part: "ownership", says: "accepted", seen: { words: "w", at: null, goesFor: 2 } };
  expect(feedbackSchema.safeParse(change).success).toBe(true);
  expect(feedbackSchema.safeParse({ ...change, says: "no" }).success).toBe(false);
  // It says which level the page went by, and can't pick another one.
  expect(feedbackSchema.parse({ ...change, level: 4 })).not.toHaveProperty("level");
  for (const goesFor of [undefined, 0, 5]) expect(feedbackSchema.safeParse({ ...change, seen: { ...change.seen, goesFor } }).success).toBe(false);
  expect(feedbackSchema.safeParse({ ...change, part: "kudos" }).success).toBe(false);
});

const week = (number: number, state: CellState, day: number): WeekCount => ({ week: number, due: new Date(Date.UTC(2027, 1, day)), current: false, homework: null, entry: { state, of: 1, done: 0, late: 0, missing: 0 } });
const named = (number: number) => ({ week: number, claims: { kudos: { noOne: false, people: [{ who: "Bo", helpedWith: "a test", now: "it passes" }] } } });

it("needs one kudos in each sprint", () => {
  const weeks = [week(2, "on-time", 5), week(3, "on-time", 12), week(4, "on-time", 19), week(5, "excused", 20), week(6, "excused", 21), week(7, "on-time", 22), week(8, "missing", 23), week(9, "open", 27)];
  const now = new Date(Date.UTC(2027, 1, 24));
  // The one in Week 2 is before the first sprint.
  expect(kudosBySprint("WEB_DEV", weeks, [named(2), named(4), { week: 7, claims: { kudos: { noOne: true, people: [] } } }], now).map(({ sprint, is }) => [sprint, is])).toEqual([[1, "given"], [2, "excused"], [3, "missing"], [4, "open"]]);
  expect(kudosBySprint("WEB_DEV", weeks.slice(0, 1), [], now)).toEqual([]);
  expect(kudosBySprint("DATA_SCIENCE", weeks, [named(4)], now)).toEqual([]);
});
