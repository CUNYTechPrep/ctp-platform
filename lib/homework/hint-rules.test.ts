import { describe, expect, it } from "vitest";

import { hintProblems, saysNever } from "./hint-rules";

describe("saysNever", () => {
  it("finds a phrase in any case, with a dash or extra spaces, and in the plural", () => {
    expect(saysNever("Use a Hash  Map here", ["hash map"])).toBe("hash map");
    expect(saysNever("a hash-map", ["hash map"])).toBe("hash map");
    expect(saysNever("two hash maps", ["hash map"])).toBe("hash map");
  });
  it.each([
    ["Use a hashmap here?", "hash map"],
    ["a HashMap, maybe", "hash map"],
    ["two hashmaps", "hash map"],
    ["a hash_map", "hash map"],
    ["a hash\u2011map", "hash map"],
    ["a hash map", "hashmap"],
    ["a look-up table", "lookup table"],
    ["a lookup table", "look-up table"],
    ["what does count+=1 do", "count += 1"],
    ["the ownerid", "owner_id"],
    ["one to many", "one-to-many"],
    ["names.forEach goes over them", "forEach"],
  ])("finds %j when the list has %j", (text, phrase) => expect(saysNever(text, [phrase])).toBe(phrase));
  it.each([
    ["put the coat away", "a way"],
    ["a rehash mapped out", "hash map"],
    ["row 21", "row 2 1"],
    ["Which hash, and which map?", "hash map"],
    ["the longest name. Length matters", "longest.length"],
    ["set it up", "setup"],
    ["or once for each of them?", "forEach"],
    ["What is the index of the first one?", "indexOf"],
  ])("leaves %j alone when the list has %j", (text, phrase) => expect(saysNever(text, [phrase])).toBeNull());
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
