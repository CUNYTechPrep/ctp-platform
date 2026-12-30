import { expect, it } from "vitest";

import { isRequiredOf, sinceWhen, whatCounts } from "./required";

const day = (date: number, hour = 12) => new Date(Date.UTC(2027, 1, date, hour));
const task = { interviewPrep: true, due: day(12) };

it("requires every other homework of everyone", () => {
  for (const since of [null, day(1), day(20)]) expect(isRequiredOf({ interviewPrep: false, due: day(12) }, since)).toBe(true);
});

it("requires an Interview Prep Task only on a team without a project", () => {
  expect(isRequiredOf(task, day(1))).toBe(true);
  expect(isRequiredOf({ ...task, due: null }, day(1))).toBe(true);
  expect(isRequiredOf(task, null)).toBe(false);
  expect(isRequiredOf({ ...task, due: null }, null)).toBe(false);
});

it("doesn't require what was due before they joined", () => {
  expect(isRequiredOf(task, day(12))).toBe(false);
  expect(isRequiredOf(task, day(13))).toBe(false);
  expect(isRequiredOf({ ...task, due: day(19) }, day(13))).toBe(true);
});

it("has no due date for what's optional", () => {
  expect(whatCounts(task, null)).toEqual({ optional: true, due: null });
  expect(whatCounts(task, day(1))).toEqual({ optional: false, due: day(12) });
});

it("knows since when someone is on such a team", () => {
  expect(sinceWhen([])).toBeNull();
  expect(sinceWhen([{ joinedAt: day(1), leftAt: day(5) }])).toBeNull();
  expect(sinceWhen([{ joinedAt: day(3), leftAt: null }])).toEqual(day(3));
  // From one to another, like when staff split a big one.
  expect(sinceWhen([{ joinedAt: day(5, 13), leftAt: null }, { joinedAt: day(1), leftAt: day(5) }])).toEqual(day(1));
  // A project in between.
  expect(sinceWhen([{ joinedAt: day(9), leftAt: null }, { joinedAt: day(1), leftAt: day(5) }])).toEqual(day(9));
});
