import { describe, expect, it } from "vitest";

import { hintProblems, saysNever } from "./hint-rules";

describe("saysNever", () => {
  it("finds a phrase in any case, with a dash or extra spaces, and in the plural", () => {
    expect(saysNever("Use a Hash  Map here", ["hash map"])).toBe("hash map");
    expect(saysNever("a hash-map", ["hash map"])).toBe("hash map");
    expect(saysNever("two hash maps", ["hash map"])).toBe("hash map");
  });
  it("only finds whole words", () => expect(saysNever("unlock the clock", ["lock"])).toBeNull());
  it("counts the signs in a piece of code", () => {
    expect(saysNever("count them all", ["count++", "count += 1"])).toBeNull();
    expect(saysNever("try count++ there", ["count++"])).toBe("count++");
    expect(saysNever("then count  += 1", ["count += 1"])).toBe("count += 1");
  });
});

describe("hintProblems", () => {
  it("is happy with a short question", () => expect(hintProblems("What does it hold before you start?", ["loop"])).toEqual([]));
  it("names everything wrong", () => {
    const text = `${"word ".repeat(80)}\n\`\`\`\nlet x\n\`\`\`\nUse a loop.`;
    expect(hintProblems(text, ["loop"])).toEqual(["It has a code block.", expect.stringContaining("and 70 is the most"), "It has no question in it.", expect.stringContaining('"loop"')]);
    for (const indent of ["    ", "        ", "\t", "  \t "]) expect(hintProblems(`What changes?\n\n${indent}print("answer")`, [])).toEqual(["It has a code block."]);
    expect(hintProblems("  ", [])).toEqual(["It's empty."]);
  });
});
