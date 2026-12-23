import { describe, expect, it } from "vitest";

import { canBeShared, nextReview, reviewOf } from "./share-state";

describe("the review classes", () => {
  it("knows which class an answer is for", () => {
    const week = (...args: Parameters<typeof reviewOf>) => reviewOf(...args)?.week ?? null;
    expect([week("CODE", 1), week("CODE", 2), week("CODE", 3), week("CODE", 6), week("CODE", 7)]).toEqual([3, 3, 7, 7, null]);
    expect([week("WRITING", 1), week("WRITING", 3), week("WRITING", 4), week("WRITING", 7), week("WRITING", 8)]).toEqual([4, 4, 8, 8, null]);
    expect(week("ENTRY", 1)).toBeNull();
  });

  it("opens on the next one, and stays on the last", () => {
    expect([null, 1, 3, 4, 5, 8, 12].map((week) => nextReview(week).week)).toEqual([3, 3, 3, 4, 7, 8, 8]);
  });

  it("leaves out self-advocacy and what is only ticked off", () => {
    expect((["CODE", "WRITING", "ENTRY", "TICK"] as const).map(canBeShared)).toEqual([true, true, false, false]);
  });
});
