import { expect, it } from "vitest";

import { NO_FEEDBACK } from "./evidence";
import type { Level } from "./badges";
import { showsNext, towardNext } from "./toward";
import type { WeekCount } from "./weeks";

const day = (week: number) => new Date(Date.UTC(2027, 0, 29 + (week - 1) * 7, 20));
const over = [[3, 4], [5, 6], [7, 8]].map((weeks) => ({ weeks, demo: day(weeks[1]!) }));
const PARTS = ["agents", "execution", "ownership", "collaboration"] as const;
const entry = (week: number, shows: Partial<Record<(typeof PARTS)[number], Level | null>>) => ({
  week,
  feedback: { ...NO_FEEDBACK, ...Object.fromEntries(Object.entries(shows).map(([part, level]) => [part, { words: "", feedback: { accepted: true, level, note: "", at: "", changed: false } }])) },
});
const weeks = (excused: number[] = []): WeekCount[] => Array.from({ length: 8 }, (_, at) => ({ week: at + 1, due: day(at + 2), current: false, homework: null, entry: { state: excused.includes(at + 1) ? ("excused" as const) : ("on-time" as const), of: 1, done: 1, late: 0, missing: 0 }, kudos: 0 }));
const toward = (entries: ReturnType<typeof entry>[], { level = 2 as Level, levelAt = day(4) as Date | null, excused = [] as number[] } = {}) => towardNext({ level, levelAt, entries, weeks: weeks(excused), over });

it("needs all four parts, and evidence from earlier sprints counts", () => {
  const some = [entry(2, { agents: 3 }), entry(4, { execution: 4, ownership: 2 }), entry(6, { collaboration: 3 }), entry(8, { agents: 2 })];
  expect(toward(some).parts.map(({ week }) => week)).toEqual([2, 4, null, 6]);
  expect(showsNext(toward(some))).toBe(false);
  expect(showsNext(toward([...some, entry(7, { ownership: 3 })]))).toBe(true);
  // At the last level there's nothing to move to.
  expect(showsNext(toward(some, { level: 4 }))).toBe(false);
});

it("asks for their level again after a sprint without it", () => {
  const all = entry(4, { agents: 3, execution: 3, ownership: 3, collaboration: 3 });
  // The sprint they moved up for asks for nothing. The two after it do.
  expect(toward([all])).toMatchObject({ without: [[5, 6], [7, 8]], waits: true });
  expect(toward([all, entry(8, { agents: 1 })])).toMatchObject({ without: [[5, 6], [7, 8]], waits: true });
  // Shown again later, so it doesn't wait anymore.
  expect(toward([all, entry(8, { agents: 2 })])).toMatchObject({ without: [[5, 6]], waits: false });
  expect(toward([all, entry(6, { agents: 2 })], { excused: [7, 8] })).toMatchObject({ without: [], waits: false });
  expect(toward([], { level: 1, levelAt: null })).toMatchObject({ without: [[3, 4], [5, 6], [7, 8]], waits: false });
});

it("doesn't guess a level for what was accepted without one", () => {
  const old = toward([entry(6, { agents: null })]);
  expect(old.noLevel).toEqual([{ id: "agents", week: 6 }]);
  expect(old.parts.every(({ week }) => week === null)).toBe(true);
  expect(old.waits).toBe(true);
});
