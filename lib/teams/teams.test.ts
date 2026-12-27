import { expect, it } from "vitest";

import { teamSchema } from "./teams";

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
