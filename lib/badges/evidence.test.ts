import { expect, it } from "vitest";

import { NO_CLAIMS } from "../homework/entry";
import { acceptedByPart, feedbackSchema, kudosBySprint, NO_FEEDBACK, standingOf } from "./evidence";
import { feedbackOn, forTheFellow, wordsOf } from "./feedback";
import type { CellState, WeekCount } from "./weeks";

const claims = { ...NO_CLAIMS, execution: { text: "I shipped it.", link: "https://example.com/pulls/1" } };

it("accepts only the words that were read", () => {
  const row = { part: "execution", accepted: true, level: 3, note: "Strong", words: wordsOf(claims, "execution"), at: new Date("2027-02-20T15:00:00Z") };
  expect(feedbackOn(claims, [row]).execution.feedback).toEqual({ accepted: true, level: 3, note: "Strong", at: "2027-02-20T15:00:00.000Z", changed: false });
  expect(feedbackOn(claims, [row]).agents.feedback).toBeNull();
  // The fellow sees that it's accepted, and not as what.
  expect(forTheFellow(feedbackOn(claims, [row])).execution.feedback).toMatchObject({ accepted: true, level: null, note: "Strong" });
  for (const execution of [{ ...claims.execution, text: "I didn't." }, { ...claims.execution, link: "https://example.com/pulls/2" }]) expect(feedbackOn({ ...claims, execution }, [row]).execution.feedback).toMatchObject({ accepted: false, level: null, changed: true });
});

it("says how far the feedback on an entry is", () => {
  const one = (more = {}) => ({ words: "w", feedback: { accepted: true, level: 2 as const, note: "", at: "2027-02-20T15:00:00.000Z", changed: false, ...more } });
  expect(standingOf(NO_FEEDBACK)).toEqual({ is: "none" });
  expect(standingOf({ ...NO_FEEDBACK, agents: one(), execution: one({ accepted: false, note: "Link it" }) })).toEqual({ is: "given", accepted: 1, of: 4 });
  expect(standingOf({ ...NO_FEEDBACK, agents: one(), execution: one({ accepted: false, changed: true }) })).toEqual({ is: "changed" });
});

it("counts what was accepted for each part, and not a note or something that changed since", () => {
  const one = (more = {}) => ({ words: "w", feedback: { accepted: true, level: null, note: "", at: "2027-02-20T15:00:00.000Z", changed: false, ...more } });
  expect(acceptedByPart([{ feedback: { ...NO_FEEDBACK, agents: one(), execution: one({ accepted: false, note: "Link it" }) } }, { feedback: { ...NO_FEEDBACK, agents: one(), ownership: one({ accepted: false, changed: true }) } }])).toEqual({ agents: 2, execution: 0, ownership: 0, collaboration: 0 });
});

it("counts picked turns as words", () => {
  const agents = (text: string) => ({ ...NO_CLAIMS, agents: { text: "A plan", link: "", picked: [{ from: "session" as const, turns: [{ who: "You" as const, text }] }] } });
  expect(wordsOf(agents("one"), "agents")).not.toBe(wordsOf(agents("two"), "agents"));
});

it("takes only parts of an entry", () => {
  const change = { submissionId: "a", part: "ownership", accepted: true, seen: { words: "w", at: null } };
  expect(feedbackSchema.safeParse(change).success).toBe(true);
  expect(feedbackSchema.safeParse({ ...change, level: 5 }).success).toBe(false);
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
