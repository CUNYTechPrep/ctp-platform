import { describe, expect, it } from "vitest";

import type { RepoWork } from "../team-badges/milestones";
import { pointsIn, type Size } from "./sizes";
import { sortPlan, standupWords, waitingOn } from "./rules";
import { allOf, askAtStandup, burndownOf, burndownWords, featuresOf, largeIn, sprintDates, sprintWork, stageOf } from "./sprint";

const day = (number: number) => new Date(Date.UTC(2027, 1, 1 + number, 20));
/** Class every seven days, Week 1 on day 0. */
const classes = [1, 2, 3, 4].map((week) => ({ week, startsAt: day((week - 1) * 7) }));
const feature = (number: number, week: number | null, { opened = null, closed = null, size = null }: { opened?: Date | null; closed?: Date | null; size?: Size | null } = {}) => ({ number, title: `Feature ${number}`, url: `#${number}`, done: closed !== null, week, size, opened, closed });
const repo = (features: RepoWork["features"], pulls: RepoWork["pulls"] = []): RepoWork => ({ url: "https://github.com/a/b", repoId: "1", isPrivate: false, features, others: [], pulls, issues: [], reviews: [], plans: new Map([1, 2, 3, 4].flatMap((week) => {
  const its = features.filter((one) => one.week === week && !one.live);
  return its.length > 0 ? [[week, { url: `m${week}`, features: its.map((one) => ({ ...one, assigneeIds: one.number === 9 ? [] : ["5"] })), unseen: false }]] : [];
})) });
const PULL = { title: "Search", url: "#", draft: false, reviewed: true, approved: false, closed: null, merged: false, closing: [] as number[], authorId: null as string | null };

describe("the stage of a sprint", () => {
  it("starts when the team says so, or by itself, and only someone finishes it", () => {
    const none = { startedAt: null, closedAt: null };
    expect([stageOf(none, false), stageOf(none, true), stageOf({ ...none, startedAt: day(1) }, false), stageOf({ ...none, closedAt: day(8) }, true)]).toEqual(["plan", "progress", "progress", "finished"]);
  });
});

describe("the work of a sprint", () => {
  it("puts each feature in its week once, with the pull requests that close it", () => {
    const work = sprintWork(repo([feature(1, 1), feature(2, 2, { closed: day(6) }), feature(3, 2), feature(9, 3), feature(5, null), feature(6, 4)], [{ ...PULL, number: 20, closing: [3] }, { ...PULL, number: 21, reviewed: false }, { ...PULL, number: 22, draft: true, closing: [6] }, { ...PULL, number: 23, closing: [2], closed: day(6) }]), [2, 3], classes, day(8));
    expect(featuresOf(work)).toMatchObject([{ number: 2, done: true, late: false, pulls: [] }, { number: 3, done: false, late: true, nobody: false, pulls: [{ number: 20, waits: "Reviewed, and not approved yet" }] }, { number: 9, late: false, nobody: true, pulls: [] }]);
    expect(work.also.map(({ number, waits }) => [number, waits])).toEqual([[21, "No review yet"], [22, "Draft"]]);
    // What's left from before comes first.
    expect(work.backlog.map(({ number, note }) => [number, note])).toEqual([[1, "Left from Week 1"], [6, null], [5, null]]);
    // It never says whose anything is.
    expect(JSON.stringify(work)).not.toMatch(/assignee|reviewer|author/i);
  });
  it("puts what a week without a class left in the Backlog, from the next class on", () => {
    const left = (now: Date) => sprintWork(repo([feature(1, 2)]), [3, 4], classes.filter(({ week }) => week !== 2), now).backlog.map(({ note }) => note);
    // Week 3 has its class on day 14.
    expect([left(day(8)), left(day(14))]).toEqual([[], ["Left from Week 2"]]);
  });
  it("has live coding without counting it", () => {
    const [mine, ours, old] = [feature(1, 2, { size: "small" }), { ...feature(2, 2, { size: "large" }), live: true }, { ...feature(3, 1), live: true }];
    const later = [4, 5].map((number) => ({ ...feature(number, null), live: true }));
    const work = sprintWork(repo([mine, ours, old, ...later]), [2, 3], classes, day(8), { outside: new Set([4]) });
    expect(featuresOf(work).map(({ number }) => number)).toEqual([1]);
    expect(work.weeks[0]!.others).toMatchObject([{ number: 2, live: true, nobody: false, who: [{ member: null, name: "Live coding" }], late: true }]);
    expect(pointsIn([...work.weeks[0]!.features, ...work.weeks[0]!.others])).toBe(1);
    expect(work.burndown).toEqual(sprintWork(repo([mine]), [2, 3], classes, day(8)).burndown);
    expect(work.backlog.map(({ number, note }) => [number, note])).toEqual([[3, "Left from Week 1, for live coding"], [4, "From outside your team, for live coding"], [5, "For live coding"]]);
  });
  it("has the other kinds too, next to the features", () => {
    const other = (number: number, week: number | null, kind: "bug" | null = "bug") => ({ ...feature(number, week, { size: "small" }), assigneeIds: ["5"], kind });
    const work = sprintWork({ ...repo([feature(1, 2), feature(2, null)], [{ ...PULL, number: 20, closing: [3] }]), others: [other(3, 2), other(4, null), other(5, 3, null), other(6, 1)] }, [2, 3], classes, day(8));
    expect(allOf(work).map(({ number, kind, week }) => [number, kind, week])).toEqual([[1, undefined, 2], [3, "bug", 2], [5, undefined, 3]]);
    expect([featuresOf(work).length, work.weeks[0]!.others[0]!.pulls.length, work.also]).toEqual([1, 1, []]);
    expect(work.backlog.map(({ number, kind, note }) => [number, kind, note])).toEqual([[6, "bug", "Left from Week 1"], [2, undefined, null], [4, "bug", null]]);
    // A finished sprint keeps their sizes too.
    const kept = sprintWork({ ...repo([]), others: [other(3, 2)] }, [2, 3], classes, day(8), { kept: new Map([[3, "large"]]) });
    expect(allOf(kept).map(({ size }) => size)).toEqual(["large"]);
    // The points left are about the features.
    expect(work.burndown!.features).toBe(1);
  });
  it("says what someone outside the team opened", () => {
    expect(sprintWork(repo([feature(1, 1), feature(2, null), feature(3, null)]), [2, 3], classes, day(8), { outside: new Set([3]) }).backlog.map(({ note }) => note)).toEqual(["Left from Week 1", null, "From outside your team"]);
  });
  it("leaves out of the Backlog what's in the sprint that's planned now", () => {
    const plan = repo([feature(1, 1), feature(2, 2), feature(3, 4), feature(4, null), feature(5, null, { closed: day(1) })]);
    const numbers = (weeks: number[], upTo?: number) => sprintWork(plan, weeks, classes, day(1), { upTo }).backlog.map(({ number }) => number);
    expect([numbers([1], 2), numbers([3, 4], 2), numbers([1])]).toEqual([[3, 4], [1, 3, 4], [2, 3, 4]]);
  });
  it("keeps a pull request that's still open when its feature is done", () => {
    const { also } = sprintWork(repo([feature(3, 2, { closed: day(6) })], [{ ...PULL, number: 20, closing: [3] }]), [2, 3], classes, day(8));
    expect(also).toMatchObject([{ number: 20, for: "done", by: null }]);
  });
  it("doesn't call a week that's still ahead left from before", () => {
    expect(sprintWork(repo([feature(1, 2)]), [3, 4], classes, day(1)).backlog).toEqual([]);
  });
});

describe("the burndown", () => {
  const dates = sprintDates([2, 3], classes)!;
  it("goes from the class before the sprint to its last class", () => {
    expect(dates).toEqual({ from: day(0), until: day(14) });
    expect(sprintDates([1], classes)).toEqual({ from: day(-7), until: day(0) });
    expect(sprintDates([8], classes)).toBeNull();
    // Without a class in its last week, the next one ends it. Without any after it, it's the last one it has.
    expect(sprintDates([2, 3], classes.filter(({ week }) => week !== 3))).toEqual({ from: day(0), until: day(21) });
    expect(sprintDates([4, 5], classes)).toEqual({ from: day(14), until: day(21) });
  });
  it("steps down when a feature is done, up when one comes in, and stops now", () => {
    const data = burndownOf([feature(1, 2, { closed: day(3) }), feature(2, 2), feature(3, 3, { opened: day(5) }), feature(4, 3, { closed: day(-2) })], dates, day(7))!;
    expect(data).toMatchObject({ total: 6, to: day(7), left: 4, features: 2, behind: 1 });
    expect(data.steps).toEqual([{ at: day(0), left: 4 }, { at: day(3), left: 2 }, { at: day(5), left: 4 }]);
    expect(data.days.map(({ left }) => left)).toEqual([4, 4, 4, 2, 2, 4, 4, 4]);
  });
  it("says it in words", () => {
    const words = (left: number, now: number) => burndownWords(burndownOf([1, 2, 3, 4].map((number) => feature(number, 2, number > left ? { closed: day(1) } : {})), dates, day(now))!);
    expect([words(3, 7), words(1, 7), words(2, 7), words(0, 7), words(1, 20)]).toEqual(["3 features left: 6 of 8 points. That's about 2 points behind the line.", "1 feature left: 2 of 8 points. That's about 2 points ahead of the line.", "2 features left: 4 of 8 points. That's right on the line.", "Every feature is done.", "1 feature wasn't done by the last class: 2 of 8 points."]);
  });
  it("goes down more for a large feature, and by the sizes of a finished sprint", () => {
    const features = [feature(1, 2, { size: "large", closed: day(3) }), feature(2, 2, { size: "small" }), feature(3, 3)];
    expect(sprintWork(repo(features), [2, 3], classes, day(7)).burndown).toMatchObject({ total: 7, left: 3, features: 2 });
    const kept = sprintWork(repo(features), [2, 3], classes, day(20), { kept: new Map<number, Size | null>([[1, null], [2, "large"]]) });
    expect(kept.burndown).toMatchObject({ total: 8, left: 6 });
    expect(featuresOf(kept).map(({ size }) => size)).toEqual([null, "large", null]);
    expect(largeIn(sprintWork(repo([...features, feature(4, 3, { size: "large" })]), [2, 3], classes, day(7))).map(({ number }) => number)).toEqual([4]);
  });
  it("isn't there before the sprint, or without a feature", () => {
    expect([burndownOf([feature(1, 2)], dates, day(-1)), burndownOf([], dates, day(3)), burndownOf([feature(1, 2)], null, day(3))]).toEqual([null, null, null]);
  });
});

describe("the question for standup", () => {
  const none = { total: 3, left: 3, late: [], dueNow: [], dueNext: [], pullRequests: [] };
  it("is about the whole plan, and stops with the classes", () => {
    expect(askAtStandup(repo([feature(2, 2)]), classes, day(10))).toContain("#2");
    expect(askAtStandup(repo([feature(2, 2)]), classes, day(40))).toBeNull();
    // What's in the Backlog has no week, and nobody asks for one.
    expect(askAtStandup(repo([feature(2, 2), feature(5, null), feature(6, 4)]), classes, day(8), { from: 2, upTo: 3 })).toContain("#2");
    expect(askAtStandup(repo([feature(5, null), feature(6, 4), feature(1, 1)]), classes, day(8), { from: 2, upTo: 3 })).not.toMatch(/#\d/);
    // Nor about what the instructor codes live, however late it is.
    expect(askAtStandup(repo([{ ...feature(1, 1), live: true }, feature(2, 2)]), classes, day(10))).toBe(askAtStandup(repo([feature(2, 2)]), classes, day(10)));
  });
  it("sorts every open feature once by when it's due", () => {
    const at = (number: number, week: number | null, open = true) => ({ number, week, open });
    const sorted = sortPlan([at(6, null), at(5, 9), at(4, 6), at(3, 5), at(2, 4), at(1, 4, false)], 5);
    expect(Object.fromEntries(Object.entries(sorted).map(([name, of]) => [name, Array.isArray(of) ? of.map(({ number }) => number) : of]))).toEqual({ total: 6, done: [1], late: [2], dueNow: [3], dueNext: [4], later: [5], noWeek: [6], left: 5 });
  });
  it("says only what's known about a pull request", () => {
    expect(waitingOn({ number: 1, draft: false, reviewed: false, approved: false })).toEqual(["no review yet"]);
    expect(waitingOn({ number: 1, draft: true, reviewed: false, approved: false })).toEqual(["draft"]);
    expect(waitingOn({ number: 1, draft: false, reviewed: true, approved: false })).toEqual([]);
  });
  it("asks about whatever matters most", () => {
    const ask = (more: object) => standupWords({ ...none, ...more }, { isToday: false, weekday: "Friday" }).question;
    expect(ask({ late: [{ number: 4 }], dueNow: [{ number: 6 }] })).toContain("#4");
    expect(ask({ dueNow: [{ number: 6 }] })).toBe("Can you show #6 working in the app on Friday?");
    expect(ask({ total: 0 })).toContain("What are you building");
  });
});
