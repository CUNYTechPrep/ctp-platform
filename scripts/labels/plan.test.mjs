import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { planLabels } from "./plan.mjs";

describe("planLabels", () => {
  it("creates missing labels, updates changed ones, and leaves the rest", () => {
    const plan = planLabels(
      [
        { name: "type: bug", color: "D73A4A", description: "Broken" },
        { name: "module: core", color: "0e8a16", description: "Core" },
        { name: "good first issue", color: "7057ff", description: "Small" },
      ],
      [
        { name: "Type: Bug", color: "ff0000", description: "old" },
        { name: "good first issue", color: "7057FF", description: "Small" },
        { name: "wontfix", color: "ffffff", description: "" },
      ],
    );
    expect(plan.create).toEqual([{ name: "module: core", color: "0e8a16", description: "Core" }]);
    expect(plan.update).toEqual([{ currentName: "Type: Bug", name: "type: bug", color: "d73a4a", description: "Broken" }]);
  });

  it("refuses duplicates and bad colors", () => {
    expect(() => planLabels([{ name: "a", color: "fff" }], [])).toThrow(/hex/);
    expect(() => planLabels([{ name: "a", color: "ffffff" }, { name: "A", color: "ffffff" }], [])).toThrow(/twice/);
  });

  it("accepts the repo's label file", () => {
    const { labels } = JSON.parse(readFileSync(new URL("../../.github/labels.json", import.meta.url), "utf8"));
    expect(planLabels(labels, []).create.length).toBe(labels.length);
  });
});
