import { describe, expect, it } from "vitest";

import { DIMENSIONS } from "../homework/entry";
import { LEVELS } from "./badges";
import { LADDER, nowAndNext, usesLadder } from "./ladder";

describe("the ladder", () => {
  it("says something of its own for every level and every part", () => {
    const all = LEVELS.flatMap((level) => DIMENSIONS.map(({ id }) => LADDER[level][id]));
    expect(all).toHaveLength(16);
    expect(new Set(all).size).toBe(16);
    for (const text of all) expect(text).toMatch(/^[A-Z].*[^.\s]$/);
  });

  it("puts a level next to the one after it, and the last one alone", () => {
    expect(nowAndNext(2)).toEqual([{ level: 2, is: "now" }, { level: 3, is: "next" }]);
    expect(nowAndNext(4)).toEqual([{ level: 4, is: "now" }]);
  });

  it("is for web development", () => {
    expect([usesLadder("WEB_DEV"), usesLadder("DATA_SCIENCE"), usesLadder(null), usesLadder(undefined)]).toEqual([true, false, false, false]);
  });
});
