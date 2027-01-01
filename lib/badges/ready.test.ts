import { expect, it } from "vitest";

import { demosDone, isReady, sprintsOver } from "./ready";
import { countWeeks, type Cell, type WeekCount } from "./weeks";

const day = (week: number, more = 0) => new Date(Date.UTC(2027, 0, 29 + (week - 1) * 7, 20) + more * 3_600_000);
const classes = Array.from({ length: 13 }, (_, at) => ({ week: at + 1, startsAt: day(at + 1) }));
const over = (now: Date) => sprintsOver("WEB_DEV", classes, now);

it("has a sprint as over once everything of its last week is due", () => {
  expect(over(day(5, -1))).toEqual([]);
  expect(over(day(5))).toEqual([{ weeks: [3, 4], over: day(5) }]);
  expect(over(day(7)).map(({ weeks }) => weeks)).toEqual([[3, 4], [5, 6]]);
  // No class comes after the last one.
  expect(over(day(13, -1))).toHaveLength(4);
  expect(over(day(13)).at(-1)!.weeks).toEqual([11, 12, 13]);
  expect(sprintsOver("WEB_DEV", [], day(9))).toEqual([]);
  expect(sprintsOver("DATA_SCIENCE", classes, day(9))).toEqual([]);
});

it("has a sprint's demo in the middle of the next one, so the first promotion call is in Week 6", () => {
  const done = (now: Date) => demosDone("WEB_DEV", classes, now).map(({ weeks }) => weeks);
  expect(done(day(6, -1))).toEqual([]);
  expect(demosDone("WEB_DEV", classes, day(6))).toEqual([{ weeks: [3, 4], over: day(5), demo: day(6) }]);
  // The weeks with a promotion call, as in the syllabus. The last sprint has its own demo.
  expect(demosDone("WEB_DEV", classes, day(13)).map(({ weeks, demo }) => [weeks.at(-1), classes.find(({ startsAt }) => startsAt.getTime() === demo.getTime())!.week])).toEqual([[4, 6], [6, 8], [8, 10], [10, 12], [13, 13]]);
  expect(done(day(13, -1))).toHaveLength(4);
  // Without a class in Week 6 it's at the next one.
  expect(demosDone("WEB_DEV", classes.filter(({ week }) => week !== 6), day(7))).toEqual([{ weeks: [3, 4], over: day(5), demo: day(7) }]);
  expect(demosDone("DATA_SCIENCE", classes, day(9))).toEqual([]);
});

const cell = (more: Partial<Cell> = {}): Cell => ({ state: "on-time", of: 1, done: 1, late: 0, missing: 0, ...more });
const EXCUSED = cell({ state: "excused", of: 0, done: 0 });
const weeks = (change: Record<number, Partial<WeekCount>> = {}, until = 6): WeekCount[] => Array.from({ length: until }, (_, at) => ({ week: at + 1, due: day(at + 2), current: false, homework: cell(), entry: cell(), ...change[at + 1] }));
const ready = (more: Partial<Parameters<typeof isReady>[0]> = {}) => isReady({ level: 1, levelAt: null, weeks: weeks(), over: over(day(7)), ...more });

it("needs everything that's due, and no more than two late in the last two sprints", () => {
  expect(ready()).toBe(true);
  for (const part of ["homework", "entry"]) expect(ready({ weeks: weeks({ 1: { [part]: cell({ done: 0, missing: 1 }) } }) })).toBe(false);
  expect(ready({ weeks: weeks({ 3: { homework: cell({ late: 1 }) }, 6: { entry: cell({ late: 1 }) } }) })).toBe(true);
  expect(ready({ weeks: weeks({ 3: { homework: cell({ late: 2 }) }, 6: { entry: cell({ late: 1 }) } }) })).toBe(false);
  // Before the last two sprints it doesn't count anymore, and what's excused never does.
  expect(ready({ weeks: weeks({ 1: { homework: cell({ late: 3 }) }, 5: { homework: EXCUSED } }) })).toBe(true);
  expect(ready({ over: over(day(9)), weeks: weeks({ 3: { homework: cell({ late: 3 }) } }, 8) })).toBe(true);
});

it("leaves someone out from when they move up until the next sprint is over", () => {
  const at = (levelAt: Date, now: Date, more = {}) => ready({ level: 2, levelAt, over: over(now), weeks: weeks(more, 8) });
  // At the Week 6 call, or a few days after it: they're back for the call in Week 8.
  for (const levelAt of [day(5, 1), day(6, 1), day(6, 90)]) expect([day(6, 91), day(7, -1), day(7), day(8, 1)].map((now) => at(levelAt, now))).toEqual([false, false, true, true]);
  // From the class of Week 7 on, a move is for Weeks 5 and 6.
  expect([day(7, 30), day(8), day(9, -1), day(9)].map((now) => at(day(7, 1), now))).toEqual([false, false, false, true]);
  // An entry from before doesn't count again.
  expect(at(day(7, 1), day(9), { 7: { entry: EXCUSED }, 8: { entry: EXCUSED } })).toBe(false);
});

it("is for nobody at the top, and for nobody without an entry or a sprint", () => {
  expect(ready({ level: 4 })).toBe(false);
  expect(ready({ over: [] })).toBe(false);
  expect(ready({ weeks: [] })).toBe(false);
  expect(ready({ weeks: weeks().map((week) => ({ ...week, entry: EXCUSED })) })).toBe(false);
  // One that's in early, for a week after the sprint, is for the next time.
  expect(ready({ weeks: weeks({}, 7).map((week) => (week.week === 7 ? week : { ...week, entry: EXCUSED })) })).toBe(false);
});

it("counts a class's homework like a fellow's own weeks", () => {
  const item = (week: number, kind: "CODE" | "ENTRY", progress: Parameters<typeof countWeeks>[0][number]["progress"]) => ({ week, due: day(week + 1), kind, progress });
  const [first, second] = countWeeks([item(1, "CODE", "turned-in-late"), item(1, "CODE", "excuse-asked"), item(1, "ENTRY", "excused"), item(2, "CODE", "not-started")], day(2));
  expect(first).toMatchObject({ week: 1, homework: { of: 2, done: 1, late: 1, missing: 1 }, entry: { state: "excused", missing: 0 } });
  expect(second).toMatchObject({ week: 2, homework: { state: "open", missing: 0 }, entry: null });
  // A vote that's still open isn't missing, also after the class.
  const vote = { ...item(1, "CODE", "not-started"), ownDue: day(2, 48) };
  expect([day(2), day(3)].map((now) => countWeeks([item(1, "CODE", "turned-in"), vote], now)[0]!.homework!.missing)).toEqual([0, 1]);
});

it("needs every class of the last sprint, attended or excused", () => {
  const outcomes = (week: number, outcome: "excused" | "unexcused" | "camera-unexcused" | "late") => [{ week, outcome }];
  for (const outcome of ["unexcused", "camera-unexcused"] as const) expect(ready({ outcomes: outcomes(6, outcome) })).toBe(false);
  for (const outcome of ["excused", "late"] as const) expect(ready({ outcomes: outcomes(6, outcome) })).toBe(true);
  // The one from the sprint before held up that sprint's promotion, and the one that's running is for the next.
  for (const week of [4, 7]) expect(ready({ outcomes: outcomes(week, "unexcused") })).toBe(true);
});
