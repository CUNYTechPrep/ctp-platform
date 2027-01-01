import { expect, it } from "vitest";

import type { HomeworkWeek, WeekItem } from "./fellow";
import { before, oldWork, weeksToPick } from "./old-work";

const item = (progress: WeekItem["progress"], more: Partial<WeekItem> = {}): WeekItem => ({ slug: "a", title: "A", kind: "CODE", quiz: false, progress, shared: false, interviewPrep: false, optional: false, ...more });
const week = (number: number, ...items: WeekItem[]): HomeworkWeek => ({ week: number, due: new Date(0), current: false, items, waiting: [] });

it("counts what's open, and not what's in, excused or optional", () => {
  expect(oldWork([week(1, item("past-due"), item("excuse-asked"), item("turned-in"), item("turned-in-late"), item("excused"), item("past-due", { optional: true })), week(2, item("turned-in")), week(3, item("started"), item("not-started"))])).toEqual([{ week: 1, count: 2, refused: 0 }, { week: 3, count: 2, refused: 0 }]);
});

it("says how many of those they got a no for", () => {
  const work = [week(1, item("past-due"), item("past-due", { slug: "no" })), week(2, item("turned-in", { slug: "in" }))];
  expect(oldWork(work, new Set(["no", "in"]))).toEqual([{ week: 1, count: 2, refused: 1 }]);
});

it("leaves out what can still come in on its own date", () => {
  const closes = { pitches: new Date(0), votes: new Date(0) };
  const all = [{ closes }, { ownDue: new Date(0) }] as Partial<WeekItem>[];
  expect(oldWork([week(1, ...all.map((more) => item("not-started", more)))])).toEqual([]);
  expect(oldWork([week(1, ...all.map((more) => item("past-due", more)))])).toEqual([{ week: 1, count: 2, refused: 0 }]);
  // A quiz that nobody closed counts as missing on the promotion list, so it can be excused.
  expect(oldWork([week(1, item("not-started", { quiz: true }))])).toEqual([{ week: 1, count: 1, refused: 0 }]);
});

it("adds up what's from before the week they joined, and offers no later week than this one", () => {
  const work = [{ week: 1, count: 4, refused: 0 }, { week: 2, count: 3, refused: 2 }, { week: 5, count: 2, refused: 1 }];
  expect([2, 3, 5, 6].map((joined) => before(work, joined))).toEqual([{ count: 4, refused: 0 }, { count: 7, refused: 2 }, { count: 7, refused: 2 }, { count: 9, refused: 3 }]);
  expect(weeksToPick(work, 5)).toEqual([2, 3, 4, 5]);
  expect([weeksToPick(work, 1), weeksToPick(work, null), weeksToPick([], 5)]).toEqual([[], [], []]);
});
