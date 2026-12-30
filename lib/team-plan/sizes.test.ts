import { readFileSync } from "node:fs";

import { expect, it } from "vitest";

import { keptSizes, pointsIn, pointsOf, sizeLabel, SIZES, sizeOf, sizesToKeep, type Size } from "./sizes";

it("reads the size from the labels, and takes the larger of two", () => {
  expect(sizeOf(["type: feature", "size: small"])).toBe("small");
  expect(sizeOf(["size: large", "size: small"])).toBe("large");
  expect(sizeOf(["Size: Medium"])).toBe("medium");
  expect(sizeOf(["type: feature", "size: huge", "large"])).toBeNull();
});

it("counts one without a size as medium", () => {
  expect([pointsOf("small"), pointsOf("medium"), pointsOf("large"), pointsOf(null)]).toEqual([1, 2, 4, 2]);
  expect(pointsIn([{ size: "large" }, { size: null }, { size: "small" }])).toBe(7);
});

it("keeps the sizes of a finished sprint, and reads only what it wrote", () => {
  const features = [{ number: 7, size: "large" as const }, { number: 9, size: null }];
  expect([...keptSizes(JSON.parse(JSON.stringify(sizesToKeep(features))))]).toEqual([[7, "large"], [9, null]]);
  for (const other of [null, "x", { 7: "huge" }, [1]]) expect(keptSizes(other).size).toBe(0);
});

it("has the labels of this repo", () => {
  const { labels } = JSON.parse(readFileSync(".github/labels.json", "utf8")) as { labels: { name: string }[] };
  for (const size of Object.keys(SIZES) as Size[]) expect(labels.map(({ name }) => name)).toContain(sizeLabel(size));
});
