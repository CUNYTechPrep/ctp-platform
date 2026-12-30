import { describe, expect, it } from "vitest";

import type { RepoWork } from "../team-badges/milestones";
import { planOf, weekToOpen, weekWork } from "./plan";
import { sortPlan, standupWords, waitingOn } from "./rules";

const day = (number: number) => new Date(Date.UTC(2027, 1, 1 + number, 20));
/** Class every seven days, Week 1 on day 0. */
const classes = [1, 2, 3, 4].map((week) => ({ week, startsAt: day((week - 1) * 7) }));
const feature = (number: number, week: number | null, { opened = null, closed = null }: { opened?: Date | null; closed?: Date | null } = {}) => ({ number, title: `Feature ${number}`, url: `#${number}`, done: closed !== null, week, opened, closed });
const repo = (features: RepoWork["features"], pulls: RepoWork["pulls"] = []): RepoWork => ({ url: "https://github.com/a/b", features, pulls, issues: [], reviews: [], plans: new Map([1, 2, 3, 4].flatMap((week) => {
  const its = features.filter((one) => one.week === week);
  return its.length > 0 ? [[week, { url: `m${week}`, features: its.map((one) => ({ ...one, assigneeIds: ["5"] })), unseen: false }]] : [];
})) });
const PULL = { title: "Search", url: "#", draft: false, reviewed: true, approved: false, closed: null, merged: false };

describe("a plan", () => {
  it("sorts every open feature once by when it's due", () => {
    const at = (number: number, week: number | null, open = true) => ({ number, week, open });
    const sorted = sortPlan([at(6, null), at(5, 9), at(4, 6), at(3, 5), at(2, 4), at(1, 4, false)], 5);
    expect(Object.fromEntries(Object.entries(sorted).map(([name, of]) => [name, Array.isArray(of) ? of.map(({ number }) => number) : of]))).toEqual({ total: 6, done: [1], late: [2], dueNow: [3], dueNext: [4], later: [5], noWeek: [6], left: 5 });
  });

  it("counts what was left at each class, and what's left now", () => {
    const plan = planOf(repo([feature(1, 1, { closed: day(5) }), feature(2, 2, { opened: day(3) }), feature(3, 3, { opened: day(9), closed: day(10) })]), classes, day(10));
    // The second one wasn't there yet at the first class, and one that says nothing about when it came always was.
    expect(plan.burndown).toEqual([{ week: 1, left: 1 }, { week: 2, left: 1 }, { week: 3, left: 1 }, { week: 4, left: null }]);
    expect(plan).toMatchObject({ week: 3, total: 3, done: 2, left: 1, classesLeft: 2, late: [{ number: 2, week: 2 }], words: { question: expect.stringContaining("#2") } });
    expect(plan.milestones.map(({ week, is }) => [week, is])).toEqual([[1, "over"], [2, "over"], [3, "now"]]);
  });

  it("never has anyone in it", () => {
    const all = repo([feature(1, 1), feature(2, null)], [{ ...PULL, number: 9 }]);
    expect(JSON.stringify([planOf(all, classes, day(1)), weekWork(all, classes, 1)])).not.toMatch(/assignee|reviewer|author/i);
  });

  it("says nothing about standup once the classes are over, and what's open is late", () => {
    expect(planOf(repo([feature(1, 4)]), classes, day(40))).toMatchObject({ week: null, words: null, classesLeft: 0, late: [{ number: 1 }] });
  });

  it("knows what happened in a week, whatever week it was due", () => {
    const all = repo([feature(1, 2, { closed: day(8) }), feature(2, 2, { closed: day(6) }), feature(3, 4, { closed: day(7) })], [{ ...PULL, number: 9, merged: true, closed: day(6) }, { ...PULL, number: 10, closed: day(6) }, { ...PULL, number: 11, merged: true, closed: day(8) }]);
    const week = weekWork(all, classes, 2)!;
    expect([week.planned, week.finished, week.merged].map((of) => of.map(({ number }) => number))).toEqual([[1, 2], [2, 3], [9]]);
    expect(weekWork(all, classes, 9)).toBeNull();
  });

  it("stays on a class for the rest of its day, because that's when its standup is written", () => {
    expect([day(6), day(7), day(7.5), day(8.5), day(40)].map((now) => weekToOpen(classes, now))).toEqual([2, 2, 2, 3, 4]);
    expect(weekToOpen([], day(1))).toBeNull();
  });
});

describe("the words", () => {
  const none = { total: 3, left: 3, late: [], noWeek: [], dueNow: [], dueNext: [], pullRequests: [] };
  it("says only what's known about a pull request", () => {
    expect(waitingOn({ number: 1, draft: false, reviewed: false, approved: false })).toEqual(["no review yet"]);
    expect(waitingOn({ number: 1, draft: true, reviewed: false, approved: false })).toEqual(["draft"]);
    expect(waitingOn({ number: 1, draft: false, reviewed: true, approved: false })).toEqual([]);
  });
  it("asks about whatever matters most", () => {
    const ask = (more: object) => standupWords({ ...none, ...more }, { isToday: false, weekday: "Friday" }).question;
    expect(ask({ late: [{ number: 4 }], noWeek: [{ number: 5 }] })).toContain("#4");
    expect(ask({ noWeek: [{ number: 5 }], dueNow: [{ number: 6 }] })).toBe("Which week is #5 due?");
    expect(ask({ dueNow: [{ number: 6 }] })).toBe("Can you show #6 working in the app on Friday?");
    expect(ask({ total: 0 })).toContain("What are you building");
  });
});
