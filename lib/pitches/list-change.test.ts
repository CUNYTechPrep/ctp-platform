import { expect, it } from "vitest";

import { listChangeSchema } from "./list-change";

const takes = (more: object) => listChangeSchema.safeParse({ do: "add", title: "Night map", about: "", ...more }).success;

it("takes what a choice says about its team, or leaves it out", () => {
  for (const more of [{}, { sizes: { min: 1, max: 1 } }, { partners: [] }, { repoUrl: "" }, { repoUrl: "https://github.com/example/map", repoLabels: ["module: map"], partners: ["tomas"] }]) expect([more, takes(more)]).toEqual([more, true]);
  for (const more of [{ sizes: { min: 4, max: 2 } }, { sizes: { min: 0, max: 2 } }, { repoUrl: "https://example.com/map" }, { repoUrl: "http://github.com/example/map" }, { repoLabels: [""] }, { project: "x" }]) expect([more, takes(more)]).toEqual([more, false]);
});

it("doesn't take it for interview prep, which has no project", () => {
  expect(listChangeSchema.safeParse({ do: "prep", about: "", expected: null, repoUrl: "" }).success).toBe(false);
});

it("takes the sizes that an edit started from, which nothing else has", () => {
  const more = { title: "Night map", about: "", sizes: { min: 1, max: 1 }, sizesFrom: { min: 3, max: 5 } };
  expect(listChangeSchema.safeParse({ do: "edit", id: "map", expected: "2027-02-01T15:00:00.000Z", ...more }).success).toBe(true);
  expect(takes(more)).toBe(false);
});
