import { expect, it } from "vitest";

import { teamSchema, unassignedName } from "./teams";

const team = { id: null, cohortId: "c", term: "SPRING", track: "WEB_DEV", name: "Owls", sectionId: null, project: "", projectUrl: "" };
const takes = (more: object) => teamSchema.safeParse({ ...team, ...more }).success;

it("takes the address of one GitHub repo", () => {
  for (const repoUrl of ["", "https://github.com/example-owls/map", "https://github.com/o/a.b_c-d", " https://github.com/o/map "]) expect(takes({ repoUrl })).toBe(true);
  for (const repoUrl of ["http://github.com/o/map", "https://github.com/o", "https://github.com/o/map/tree/main", "https://github.com/o/..", "https://github.com.example.com/o/map", "https://github.com@example.com/o/map", "https://user@github.com/o/map", "https://gist.github.com/o/map", "https://github.com/o/map?tab=readme", "https://github.com/o/map#x", "javascript:alert(1)", "https://github.com/-o/map", "https://github.com/o/map\nx"]) expect([repoUrl, takes({ repoUrl })]).toEqual([repoUrl, false]);
});

it("doesn't need the parts an older page doesn't send", () => {
  expect(takes({})).toBe(true);
  expect(takes({ partners: ["a"] })).toBe(true);
});

it("takes labels the way GitHub compares them, in any case and once", () => {
  const labels = teamSchema.shape.repoLabels;
  expect(labels.parse(["Module: Admin", " module: admin ", "module: partners"])).toEqual(["module: admin", "module: partners"]);
  expect(labels.parse(undefined)).toBeUndefined();
  for (const wrong of [[""], ["x".repeat(51)], Array.from({ length: 11 }, (_, at) => `l${at}`)]) expect(labels.safeParse(wrong).success).toBe(false);
});

it("needs a name, except for a team without a project", () => {
  expect(takes({ name: " " })).toBe(false);
  expect(takes({ name: "", noProject: false })).toBe(false);
  expect(takes({ name: "", noProject: true })).toBe(true);
  expect(teamSchema.safeParse({ ...team, name: "", track: "" }).error!.issues.map(({ path }) => path[0]).sort()).toEqual(["name", "track"]);
  for (const wrong of [null, undefined, "x", []]) expect(teamSchema.safeParse(wrong).success).toBe(false);
});

it("gives the first name that's free", () => {
  expect(unassignedName(["Owls"])).toBe("Unassigned");
  expect(unassignedName(["unassigned", "Owls"])).toBe("Unassigned 2");
  expect(unassignedName(["Unassigned", "Unassigned 3"])).toBe("Unassigned 2");
});
