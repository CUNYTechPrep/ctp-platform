import { expect, it } from "vitest";

import { NO_FEEDBACK } from "./evidence";
import type { Level } from "./badges";
import { showsNext, towardNext, unreadInWords, unreadParts } from "./toward";
import type { WeekCount } from "./weeks";

const day = (week: number) => new Date(Date.UTC(2027, 0, 29 + (week - 1) * 7, 20));
const over = [[3, 4], [5, 6], [7, 8]].map((weeks) => ({ weeks, over: day(weeks[1]! + 1) }));
const PARTS = ["agents", "execution", "ownership", "collaboration"] as const;
const entry = (week: number, shows: Partial<Record<(typeof PARTS)[number], Level | null>>) => ({
  week,
  claims: { agents: { text: "" }, execution: { text: "" }, ownership: { text: "" }, collaboration: { text: "" } },
  feedback: { ...NO_FEEDBACK, ...Object.fromEntries(Object.entries(shows).map(([part, level]) => [part, { words: "", feedback: { accepted: true, notYet: false, level, note: "", at: "", changed: false } }])) },
});
const weeks = (excused: number[] = []): WeekCount[] => Array.from({ length: 8 }, (_, at) => ({ week: at + 1, due: day(at + 2), current: false, homework: null, entry: { state: excused.includes(at + 1) ? ("excused" as const) : ("on-time" as const), of: 1, done: 1, late: 0, missing: 0 } }));
const toward = (entries: ReturnType<typeof entry>[], { level = 2 as Level, levelAt = day(4) as Date | null, excused = [] as number[] } = {}) => towardNext({ level, levelAt, entries, weeks: weeks(excused), over });

it("needs all four parts for the next level, and evidence from earlier sprints counts", () => {
  const some = [entry(2, { agents: 3 }), entry(4, { execution: 3, ownership: 2 }), entry(6, { collaboration: 3 }), entry(8, { agents: 2 })];
  expect(toward(some).parts.map(({ week }) => week)).toEqual([2, 4, null, 6]);
  expect(showsNext(toward(some))).toBe(false);
  const all = [...some, entry(7, { ownership: 3 })];
  expect(showsNext(toward(all))).toBe(true);
  // After the move it starts from nothing: a claim is for the level they went for then.
  expect(toward(all, { level: 3 }).parts.every(({ week }) => week === null)).toBe(true);
  // At the last level there's nothing to move to.
  expect(showsNext(toward(some, { level: 4 }))).toBe(false);
});

it("says which sprints had nothing accepted, and doesn't wait for that", () => {
  const all = entry(4, { agents: 3, execution: 3, ownership: 3, collaboration: 3 });
  // The sprint they moved up for asks for nothing. The two after it do.
  expect(toward([all]).without).toEqual([[5, 6], [7, 8]]);
  expect(showsNext(toward([all]))).toBe(true);
  // For any level, also without one.
  expect(toward([all, entry(8, { agents: 1 }), entry(5, { ownership: null })]).without).toEqual([]);
  expect(toward([all, entry(6, { agents: 2 })], { excused: [7, 8] }).without).toEqual([]);
  expect(toward([], { level: 1, levelAt: null }).without).toEqual([[3, 4], [5, 6], [7, 8]]);
});

it("counts what nobody has read apart from what was read", () => {
  const said = (changed: boolean) => ({ words: "", feedback: { accepted: false, notYet: false, level: null, note: "Say why", at: "", changed } });
  const wrote = (week: number, feedback = {}, empty = {}) => ({ week, claims: { agents: { text: "a" }, execution: { text: "b" }, ownership: { text: "c" }, collaboration: { text: "d" }, ...empty }, feedback: { ...NO_FEEDBACK, ...feedback } });
  const read = { agents: said(false), execution: said(false), ownership: said(false) };
  expect(unreadParts([wrote(6, read), wrote(5, {}, { agents: { text: " " } })])).toEqual([...["execution", "ownership", "collaboration"].map((id) => ({ id, week: 5, changed: false })), { id: "collaboration", week: 6, changed: false }]);
  expect(unreadInWords(unreadParts([wrote(6, read), wrote(5)]))).toBe("5 parts from Weeks 5 and 6 have no feedback yet.");
  expect(unreadInWords(unreadParts([wrote(6, read)]))).toBe("1 part from Week 6 has no feedback yet.");
  // Feedback on other words isn't feedback on these.
  const changed = { ...read, collaboration: said(true) };
  expect(unreadInWords(unreadParts([wrote(6, changed)]))).toBe("1 part from Week 6 changed since the feedback.");
  expect(unreadInWords(unreadParts([wrote(6, changed), wrote(7)]))).toBe("5 parts from Weeks 6 and 7 have no feedback yet, or changed since.");
  expect(unreadInWords(unreadParts([wrote(6, { ...read, collaboration: said(false) })]))).toBeNull();
});

it("doesn't guess a level for what was accepted without one", () => {
  const old = toward([entry(6, { agents: null })]);
  expect(old.noLevel).toEqual([{ id: "agents", week: 6 }]);
  expect(old.parts.every(({ week }) => week === null)).toBe(true);
});

it("says that nothing was accepted only once everything from that sprint is answered", () => {
  const written = (week: number, says: "nothing" | "not-yet") => {
    const one = entry(week, {});
    return { ...one, claims: { ...one.claims, agents: { text: "I asked first." } }, feedback: { ...one.feedback, agents: { words: "", feedback: says === "nothing" ? null : { accepted: false, notYet: true, level: null, note: "Show it.", at: "", changed: false } } } };
  };
  expect(toward([written(3, "nothing"), written(4, "not-yet"), written(5, "not-yet")]).without).toEqual([[5, 6], [7, 8]]);
});
