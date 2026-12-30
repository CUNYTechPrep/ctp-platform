import { existsSync } from "node:fs";
import { expect, it } from "vitest";

import { sprintOf, sprintOfNotes, sprintWeeks, streakOf, topTeams, weeksInWords } from "./board";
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

it("ranks teams by the badges of a sprint, shares a place, and stops after the third", () => {
  const places = topTeams([team("Late", 5), team("Owls", 5, 6), team("Boats", 3, 5, 6), team("None", 3, 4), team("Early", 6)], [5, 6]).map(({ place, team: { name } }) => [place, name]);
  expect(places).toEqual([[1, "Boats"], [1, "Owls"], [3, "Early"], [3, "Late"]]);
  // The fourth place isn't on it, and a week without a badge counts as nothing.
  expect(topTeams([team("A", 1, 2, 3, 4), team("B", 1, 2, 3), team("C", 1, 2), team("D", 1), team("E")], [1, 2, 3, 4]).map(({ team: { name } }) => name)).toEqual(["A", "B", "C"]);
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
