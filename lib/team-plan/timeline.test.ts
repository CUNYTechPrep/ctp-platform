import { describe, expect, it } from "vitest";

import { barsOf, spanOf, stateOf, teamWords, type TimelineFeature } from "./timeline";

const day = (date: number, month = 2) => new Date(Date.UTC(2027, month, date, 20));
const sprints = [1, 2, 3].map((sprint) => ({ sprint, from: day(1 + (sprint - 1) * 14), until: day(1 + sprint * 14) }));
const feature = (number: number, from: Date, due: Date, state: TimelineFeature["state"] = "open"): TimelineFeature => ({ id: `r#${number}`, number, title: `Feature ${number}`, url: `#${number}`, week: 1, from, due, state });

describe("the part of the semester that shows", () => {
  const shown = (now: Date, span: "near" | "all" = "near") => spanOf(sprints, span, now)?.sprints.map(({ sprint }) => sprint);
  it("has the sprint that's on and the next one, and never fewer than two", () => {
    expect(shown(day(1, 0))).toEqual([1, 2]);
    expect(shown(day(20))).toEqual([2, 3]);
    expect(shown(day(30))).toEqual([2, 3]);
    expect(shown(day(1, 6))).toEqual([2, 3]);
    expect(shown(day(20), "all")).toEqual([1, 2, 3]);
    expect(spanOf([], "all", day(1))).toBeNull();
  });
});

describe("barsOf", () => {
  const span = { from: day(1), until: day(29) };
  it("puts features next to each other where there's room, and leaves out what's outside", () => {
    const bars = barsOf([feature(3, day(15), day(22)), feature(1, day(1), day(8)), feature(2, day(1), day(15)), feature(4, day(29), day(30))], span);
    expect(bars.map(({ number, lane, left, width }) => [number, lane, left, width])).toEqual([[1, 0, 0, 25], [2, 1, 0, 50], [3, 0, 50, 25]]);
  });
  it("cuts one that starts before the span", () => {
    expect(barsOf([feature(1, day(20, 1), day(8))], span)[0]).toMatchObject({ left: 0, width: 25 });
  });
});

it("is late from the class it's due by, unless it's done", () => {
  expect(stateOf(null, day(8), day(7))).toBe("open");
  expect(stateOf(null, day(8), day(8))).toBe("late");
  expect(stateOf(day(9), day(8), day(10))).toBe("done");
});

it("says in one sentence how a team is doing", () => {
  const team = { id: "a", name: "Owls", is: "shown" as const, unplaced: 0, features: [feature(1, day(1), day(8), "done"), feature(2, day(1), day(8), "late")] };
  expect(teamWords(team)).toBe("1 of 2 features done, 1 late.");
  expect(teamWords({ ...team, features: [], unplaced: 2 })).toBe("Nothing planned with a week yet. 2 more without a week.");
  expect(teamWords({ ...team, is: "private" })).toMatch(/private/);
});
