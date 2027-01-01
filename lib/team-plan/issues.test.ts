import { describe, expect, it } from "vitest";

import type { PlanClash } from "./clashes";
import { issuesOf, needsSomeone } from "./issues";
import type { SprintFeature, SprintWork } from "./sprint";

const day = (date: number) => new Date(Date.UTC(2027, 0, date, 20));
const feature = (number: number, week: number, more: Partial<SprintFeature> = {}): SprintFeature => ({ number, title: `Issue ${number}`, url: `#${number}`, week, size: null, done: false, late: false, nobody: false, who: [], pulls: [], ...more });
const work = (...features: SprintFeature[]): SprintWork => ({ url: "", weeks: [2, 3].map((week) => ({ week, due: day(1 + (week - 1) * 7), url: null, others: [], features: features.filter((one) => one.week === week) })), also: [], backlog: [], burndown: null, unseen: false });
const clash = (blocked: [string, string | null], by: [string, string | null]): PlanClash => ({ line: { id: `${blocked[0]}-${by[0]}`, warn: true, parts: [] }, is: "same day", due: day(8), blocked: { title: blocked[0], url: blocked[0], team: blocked[1] }, by: { title: by[0], url: by[0], team: by[1] } });
const none = { clashes: [], waits: [] };

describe("the issues of a sprint", () => {
  it("have what needs someone first, then by the class they're due by, and what's done last", () => {
    const { issues } = issuesOf(work(feature(9, 2, { done: true }), feature(8, 3), feature(7, 3), feature(6, 2), feature(5, 2, { late: true }), feature(4, 3)), { clashes: [clash(["#4", null], ["larks#1", "Day Larks"])], waits: [] });
    expect(issues.map(({ number, is }) => [number, is])).toEqual([[5, "late"], [4, "blocked"], [6, "open"], [7, "open"], [8, "open"], [9, "done"]]);
    expect(issues.map(({ due }) => due)).toEqual([day(8), day(15), day(8), day(15), day(15), day(8)]);
  });
  it("say what they wait for and what waits for them, and the rest stays on its own", () => {
    const mine = clash(["#1", null], ["#2", null]);
    const theirs = clash(["larks#1", "Day Larks"], ["#2", null]);
    const elsewhere = clash(["larks#2", "Day Larks"], ["#99", null]);
    const { issues, rest } = issuesOf(work(feature(1, 3), feature(2, 3)), { clashes: [mine, theirs, elsewhere], waits: [] });
    expect(issues.map(({ number, is, waitsFor, holdsUp }) => [number, is, waitsFor, holdsUp])).toEqual([[1, "blocked", [mine], []], [2, "open", [], [theirs]]]);
    expect(rest.clashes).toEqual([elsewhere]);
  });
  it("have one that waits for a review before one that nobody has, and then the others", () => {
    const pull = { number: 20, url: "#20", waits: "No review yet" };
    const { issues } = issuesOf(work(feature(1, 2), feature(2, 2, { nobody: true }), feature(3, 2, { pulls: [pull] }), feature(4, 2, { pulls: [{ ...pull, waits: "Approved" }] })), none);
    expect(issues.map(({ number }) => number)).toEqual([3, 2, 1, 4]);
  });
  it("aren't blocked once they're done", () => expect(issuesOf(work(feature(1, 2, { done: true })), { clashes: [clash(["#1", null], ["#2", null])], waits: [] }).issues[0]!.is).toBe("done"));
});

describe("what needs someone", () => {
  const says = (...features: SprintFeature[]) => { const needs = needsSomeone(issuesOf(work(...features), none).issues); return needs && `${needs.start}${needs.rest}`; };
  it("is nothing, one thing or more", () => {
    expect(says(feature(1, 2), feature(2, 2, { done: true, nobody: true }))).toBeNull();
    expect(says(feature(1, 2, { late: true }))).toBe("One is late.");
    expect(says(feature(1, 2, { nobody: true }), feature(2, 2, { nobody: true }))).toBe("Two have nobody yet.");
    expect(says(feature(1, 2, { late: true }), feature(2, 3, { nobody: true }), feature(3, 3, { nobody: true }))).toBe("Three need someone: one is late and two have nobody yet.");
  });
  it("counts one that waits for a review", () => {
    const pulls = [{ number: 20, url: "#20", waits: "No review yet" }];
    expect(says(feature(1, 2, { pulls }))).toBe("One waits for a review.");
    expect(says(feature(1, 2, { pulls, nobody: true }), feature(2, 2, { pulls }), feature(3, 2, { nobody: true }))).toBe("Three need someone: two wait for a review and one has nobody yet.");
  });
  it("counts one that's late and has nobody once", () => expect(says(feature(1, 2, { late: true, nobody: true }))).toBe("One is late."));
});
