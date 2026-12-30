import { expect, it } from "vitest";

import { sinceWhen, whatCounts } from "./required";

const day = (date: number, hour = 12) => new Date(Date.UTC(2027, 1, date, hour));
const task = { interviewPrep: true, tour: null, due: day(12), classes: [] };

const on = (noProject: Date | null, any = noProject ?? day(1)) => ({ any, noProject });

it("requires every other homework of everyone", () => {
  for (const team of [undefined, on(day(1)), on(null)]) expect(whatCounts({ ...task, interviewPrep: false }, team)).toEqual({ optional: false, due: day(12) });
});

it("requires an Interview Prep Task only on a team without a project", () => {
  expect(whatCounts(task, on(day(1)))).toEqual({ optional: false, due: day(12) });
  expect(whatCounts({ ...task, due: null }, on(day(1)))).toEqual({ optional: false, due: null });
  // What's optional has no due date.
  for (const team of [undefined, on(null)]) for (const due of [day(12), null]) expect(whatCounts({ ...task, due }, team)).toEqual({ optional: true, due: null });
});

it("doesn't require what was due before they joined", () => {
  for (const joined of [day(12), day(13)]) expect(whatCounts(task, on(joined)).optional).toBe(true);
  expect(whatCounts({ ...task, due: day(19) }, on(day(13)))).toEqual({ optional: false, due: day(19) });
});

it("requires the team tour of whoever is on a team, with days to do it", () => {
  const tour = { interviewPrep: false, tour: "TEAM" as const, due: day(12), classes: [5, 12, 19, 26].map((date, index) => ({ week: index + 2, startsAt: day(date) })) };
  expect(whatCounts(tour, undefined)).toEqual({ optional: true, due: null });
  const due = (joined: Date) => whatCounts(tour, on(null, joined)).due;
  // On a team long before, on the last moment for that class, and a minute too late for it.
  expect([day(1), day(9), new Date(day(9).getTime() + 60_000), day(18), day(25)].map(due)).toEqual([day(12), day(12), day(19), day(26), null]);
  expect(whatCounts({ ...tour, due: null }, on(null))).toEqual({ optional: false, due: null });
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
