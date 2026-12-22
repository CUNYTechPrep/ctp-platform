import { describe, expect, it } from "vitest";

import { matchesExpected } from "./compare";

describe("matchesExpected", () => {
  it.each([
    [[1, [2]], [1, [2]], true],
    [[1, 2], [2, 1], false],
    [[1], [1, 2], false],
    [undefined, null, false],
    [null, null, true],
    [1, true, false],
    ["1", 1, false],
    [{ a: 1, b: [2] }, { b: [2], a: 1 }, true],
    [{ a: 1, b: 2 }, { a: 1 }, false],
    [{ toString: 1 }, { a: 1 }, false],
    [[], {}, false],
    [new Map([["a", 1]]), { a: 1 }, false],
  ])("%o against %o is %s", (got, expected, answer) => {
    expect(matchesExpected(got, expected)).toBe(answer);
  });
});
