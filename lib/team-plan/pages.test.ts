import { expect, it } from "vitest";

import { SPRINT_PAGES, sprintTabs } from "./pages";

const row = (of: Partial<Parameters<typeof sprintTabs>[0]> = {}) => sprintTabs({ here: "sprint", sprint: 2, team: null, shares: false, ...of });

it("has every page in one row, and the shared issues only for a team that shares its repo", () => {
  expect(row().pages.map(({ title }) => title)).toEqual(["Overview", "Planning", "Roles", "Start sprint", "Standup", "Every team"]);
  expect(row({ shares: true }).pages.map(({ title }) => title)).toEqual(["Overview", "Planning", "Roles", "Start sprint", "Standup", "Shared issues", "Every team"]);
});

it("is on the page that's open, each of them", () => {
  for (const { id, title } of SPRINT_PAGES) {
    const { pages, current } = row({ here: id, shares: true, team: "owls" });
    expect(pages.filter(({ url }) => url === current).map((page) => page.title)).toEqual([title]);
  }
});

it("keeps the sprint on every page, and the team for someone who plans with more than one", () => {
  expect(row({ here: "standup", sprint: 1, shares: true }).pages.map(({ url }) => url)).toEqual(["/me/sprint?sprint=1", "/me/sprint/planning?sprint=1", "/me/sprint/planning/roles?sprint=1", "/me/sprint/planning/start?sprint=1", "/me/sprint/standup?sprint=1", "/me/sprint/planning/all-teams?sprint=1", "/me/sprint/teams?sprint=1"]);
  expect(row({ team: "owls" }).pages.map(({ url }) => url)[2]).toBe("/me/sprint/planning/roles?sprint=2&team=owls");
  expect(row({ sprint: null }).pages[1]!.url).toBe("/me/sprint/planning");
});
