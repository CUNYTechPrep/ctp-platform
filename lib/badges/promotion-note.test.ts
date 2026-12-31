import { expect, it } from "vitest";

import { checkIns, noOneTwice } from "./check-in";
import type { Dimension } from "../homework/entry";
import { NO_FEEDBACK } from "./evidence";
import { draftNote, northStarNow, promotionNoteSchema } from "./promotion-note";
import type { TowardNext } from "./toward";

const over = new Date("2027-02-26T20:00:00Z");
const last = { weeks: [3, 4], over };
const toward = (more: Partial<TowardNext> = {}): TowardNext => ({ level: 2, next: 3, parts: [{ id: "agents", week: 4 }, { id: "execution", week: 3 }, { id: "ownership", week: null }, { id: "collaboration", week: null }], without: [], waits: false, noLevel: [], ...more });
const NONE = { agents: { text: "" }, execution: { text: "" }, ownership: { text: "" }, collaboration: { text: "" } };
/** Only what someone answered. */
const entry = (week: number, part: Dimension, note: string) => ({ week, claims: NONE, feedback: { ...NO_FEEDBACK, [part]: { words: "", feedback: { accepted: false, level: null, note, at: "", changed: false } } } });

it("says what moved and what's needed, from the check marks and notes", () => {
  const entries = [entry(3, "ownership", "An older note"), entry(4, "ownership", "Break the next one into issues."), entry(4, "agents", "Strong"), entry(5, "collaboration", "From after the sprint")];
  expect(draftNote({ toward: toward(), levelAt: over, last, entries })).toBe("Where you are\nYou moved up to FE2 after Weeks 3 and 4.\n\nAlready there for FE3: Agents and Execution.\n\nWhat's next\nStill needed for FE3: Ownership and Collaboration.\n\nOwnership: Break the next one into issues.");
  expect(draftNote({ toward: toward({ waits: true }), levelAt: new Date(over.getTime() - 1), last, entries: [] })).toMatch(/^Where you are\nYou're at FE2 after.*Show FE2 again in your next entry first\. Then FE3 is open again\.$/s);
  expect(draftNote({ toward: toward({ level: 4, next: null }), levelAt: null, last, entries })).toBe("Where you are\nYou're at FE4 after Weeks 3 and 4.");
});

it("never says that something is missing while a part waits for feedback", () => {
  const unread = { week: 5, claims: { ...NONE, agents: { text: "I had it explain its plan." } }, feedback: NO_FEEDBACK };
  const note = (more: Partial<TowardNext>, entries = [entry(4, "ownership", "Break it into issues."), unread]) => draftNote({ toward: toward({ waits: true, ...more }), levelAt: null, last, entries });
  expect(note({})).toBe("Where you are\nYou're at FE2 after Weeks 3 and 4.\n\nAlready there for FE3: Agents and Execution.");
  // One that was accepted without a level may show it too.
  expect(note({ noLevel: [{ id: "ownership", week: 3 }] }, [])).toBe(note({}));
  expect(note({}, [])).toMatch(/Still needed.*Show FE2 again/s);
});

it("takes a note back with no words, and has a longest one", () => {
  const note = { userId: "u", semesterId: "s", sprint: 1, text: "  ", northStar: "", seen: null };
  expect(promotionNoteSchema.parse(note).text).toBe("");
  expect(promotionNoteSchema.safeParse({ ...note, text: "a".repeat(2001) }).success).toBe(false);
  expect(promotionNoteSchema.safeParse({ ...note, northStar: "a".repeat(241) }).success).toBe(false);
});

it("goes by the North Star of the newest note, also when that one has none", () => {
  const note = (day: number, northStar: string | null) => ({ northStar, sentAt: `2027-03-0${day}T15:00:00.000Z` });
  expect(northStarNow([])).toBeNull();
  expect(northStarNow([note(5, "Start the weekly review."), note(1, "Older")])).toBe("Start the weekly review.");
  expect(northStarNow([note(1, "Older"), note(5, "Start the weekly review.")])).toBe("Start the weekly review.");
  expect(northStarNow([note(5, null), note(1, "Older")])).toBeNull();
});

it("asks to check in after two entries running, and not after one", () => {
  const wrote = (...noOne: boolean[]) => noOne.map((one, at) => ({ week: at + 1, noOne: one }));
  expect(noOneTwice(wrote(false, true, true))).toBe(true);
  expect(noOneTwice(wrote(true, true, false))).toBe(false);
  expect(noOneTwice(wrote(true))).toBe(false);
});

it("only looks at the last sprint, and at the first level after Week 10", () => {
  const sprints = [last, { weeks: [9, 10], over }];
  expect(checkIns({ toward: toward({ without: [[3, 4]] }), over: sprints, entries: [] })).toEqual([]);
  expect(checkIns({ toward: toward({ level: 1, without: [[9, 10]] }), over: sprints, entries: [] })).toEqual(["Nothing is accepted at FE1 or higher in Weeks 9 and 10.", "They're still at FE1 after the Week 10 call."]);
  expect(checkIns({ toward: toward({ level: 1 }), over: [last], entries: [] })).toEqual([]);
  expect(checkIns({ toward: null, over: [], entries: [] })).toEqual([]);
});
