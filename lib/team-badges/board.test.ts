import { existsSync } from "node:fs";
import { expect, it } from "vitest";

import { appInWords, appsTogether, sprintOf, sprintOfNotes, sprintWeeks, streakAt, streakOf, together, weeksInWords } from "./board";
import { TEAM_BADGES } from "./sets";

const sprints = { first: 3, weeks: 2, count: 5, last: 13 };
const team = (name: string, ...weeks: number[]) => ({ name, badges: weeks.map((week) => ({ badge: "HOMEWORK", week })) });

it("puts each week in its sprint", () => {
  expect([1, 2, 3, 4, 5, 6, 10, 13].map((week) => sprintOf(sprints, week))).toEqual([0, 0, 1, 1, 2, 2, 4, 5]);
  // The notes from before the first sprint are on its page, and it locks them.
  expect([1, 2, 3, 12, 13].map((week) => sprintOfNotes(sprints, week))).toEqual([1, 1, 1, 5, 5]);
  expect([1, 4, 5].map((sprint) => sprintWeeks(sprints, sprint))).toEqual([[3, 4], [9, 10], [11, 12, 13]]);
  expect([[3], [5, 6]].map(weeksInWords)).toEqual(["Week 3", "Weeks 5 and 6"]);
});

it("counts the teams that have every badge they could get in a sprint, and leaves out the ones that could get none", () => {
  const one = (badges: number[], could: number[]) => ({ badges: team("", ...badges).badges, could: team("", ...could).badges });
  const count = (...teams: ReturnType<typeof one>[]) => together(teams, ["MILESTONE", "HOMEWORK"], [5, 6]);
  // Both weeks, the only week it had something in, one of two, and nothing in this sprint.
  expect(count(one([5, 6], [5, 6]), one([6], [6]), one([5], [5, 6]), one([3, 4], [3, 4]), one([], []))).toEqual([{ kind: "HOMEWORK", done: 2, of: 3 }]);
  // Nobody finished: it isn't said.
  expect(count(one([5], [5, 6]), one([], [5]))).toEqual([]);
});

it("counts the teams of each app that could finish a milestone, and leaves out one that would say which team didn't", () => {
  const week = (badge: string) => (one: number) => ({ badge, week: one });
  const one = (had: number[], could: number[]) => ({ badges: had.map(week("MILESTONE")), could: could.map(week("MILESTONE")) });
  const all = one([5, 6], [5, 6]);
  const apps = [
    { name: "Two", teams: [all, all, one([], [])] },
    { name: "Platform", teams: [all, all, all, all, one([5], [5, 6])] },
    { name: "Four", teams: [all, all, all, one([5], [5, 6])] },
    { name: "Campus", teams: [all, all, all, one([], [])] },
    { name: "Two of three", teams: [all, all, one([], [6])] },
    { name: "Nobody yet", teams: [one([], [5]), one([], [5]), one([], [5])] },
  ];
  expect(appsTogether(apps, "MILESTONE", [5, 6])).toEqual([{ name: "Campus", done: 3, of: 3 }, { name: "Platform", done: 4, of: 5 }]);
  expect(appInWords({ name: "CTP Platform", done: 4, of: 5 }, false)).toBe("CTP Platform: 4 of 5 teams finished everything they planned.");
  expect(appInWords({ name: "CTP Platform", done: 4, of: 5 }, true)).toBe("CTP Platform: 4 of 5 teams finished everything they planned so far.");
});

it("shows a streak as it was when the sprint ended", () => {
  const { badges } = team("Owls", 3, 4, 5, 6, 7);
  expect(streakAt(badges, "HOMEWORK", [5, 6], 8)).toBe(4);
  expect(streakAt(badges, "HOMEWORK", [7, 8], 8)).toBe(5);
  expect(streakAt(team("Owls", 3, 4, 5).badges, "HOMEWORK", [5, 6], 7)).toBe(0);
  expect(streakAt(badges, "HOMEWORK", [], null)).toBe(0);
});

it("counts weeks right after each other, and waits for the one that's running", () => {
  const badges = team("Owls", 2, 4, 5, 6).badges;
  expect([6, 7, 8, null].map((now) => streakOf(badges, "HOMEWORK", now))).toEqual([3, 3, 0, 0]);
  expect(streakOf(badges, "MILESTONE", 6)).toBe(0);
});

it("has a picture for each badge, and an id of its own", () => {
  for (const set of Object.values(TEAM_BADGES)) {
    expect(new Set(set.kinds.map(({ id }) => id)).size).toBe(set.kinds.length);
    for (const { picture, streak } of set.kinds) for (const file of [picture, streak ?? picture]) expect(existsSync(`public${file}`), file).toBe(true);
  }
});
