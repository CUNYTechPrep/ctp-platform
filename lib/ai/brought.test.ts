import { describe, expect, it } from "vitest";

import { fromSomewhere, inWholeMillions, isBroughtModel, nameForModel, newShortSchema, offersSchema, ownLimitSchema, providerModelSchema, readTokens, shortSchema, usedInWords } from "./brought";

describe("a partner's models", () => {
  it("get a short name each, and never the same one twice", () => {
    expect(nameForModel("claude-haiku-5-5", [])).toBe("claude-haiku-5-5");
    expect(nameForModel("meta-llama/llama-4:free", [])).toBe("llama-4:free");
    expect(nameForModel("one/sample", ["sample"])).toBe("sample-2");
    expect(nameForModel("one/sample", ["sample", "sample-2"])).toBe("sample-3");
    expect(nameForModel("@cf/", [])).toBe("model");
    // A name that starts like a key isn't taken.
    for (const model of ["vendor/sk-sample", "vendor/sk-sk-_sample"]) expect(offersSchema.safeParse([{ name: nameForModel(model, []), model, limit: null }]).success).toBe(true);
    const long = nameForModel("x".repeat(150), ["x".repeat(40)]);
    expect(long).toHaveLength(38);
    expect(isBroughtModel(`acme/${long}`)).toBe(true);
  });

  it("aren't ours, and ours aren't theirs", () => {
    expect(["code", "generate", "acme/", "Acme/haiku", "acme/a/b", "acme/sk-made-up"].filter(isBroughtModel)).toEqual([]);
    expect(isBroughtModel("acme/claude-haiku-5-5")).toBe(true);
  });

  it("can't have a key where a name goes", () => {
    for (const schema of [shortSchema, providerModelSchema]) expect(schema.safeParse("sk-made-up-key").success).toBe(false);
    // The page to connect one has that address.
    expect(["new", "new-one"].map((short) => newShortSchema.safeParse(short).success)).toEqual([false, true]);
  });

  it("are in the list once", () => {
    const one = { name: "small", model: "sample-small", limit: null };
    expect(offersSchema.safeParse([one, { ...one, name: "other" }]).success).toBe(false);
    expect(offersSchema.safeParse([one, { ...one, model: "other" }]).success).toBe(false);
    expect(offersSchema.safeParse([one, { name: "large", model: "sample-large", limit: 5 }]).success).toBe(true);
  });
});

it("reads tokens the way people type them", () => {
  expect(["", " ", "1,200,000", "0", "1.5", "-1", "a lot", "999999999999"].map(readTokens)).toEqual([null, null, 1_200_000, 0, undefined, undefined, undefined, undefined]);
});

it("says how much was used in whole millions, and only when enough fellows have a key", () => {
  expect([usedInWords(9_000_000, 4), usedInWords(9_400_000, 5), usedInWords(900_000, 5)]).toEqual(["Not enough use yet to show", "About 9 million tokens", "Under 1 million tokens"]);
});

it("takes a partner's own limit in whole millions", () => {
  expect([null, 0, 5_000_000, 5_000_001, 9_000].map((limit) => ownLimitSchema.safeParse(limit).success)).toEqual([true, true, true, false, false]);
  expect([0, 1, 5_000_000, 5_000_001].map(inWholeMillions)).toEqual([0, 1_000_000, 5_000_000, 6_000_000]);
});

it("starts somewhere else in a list, and has all of it", () => {
  expect([0, 1, 3].map((start) => fromSomewhere(["a", "b", "c", "d"], start).join(""))).toEqual(["abcd", "bcda", "dabc"]);
  expect(fromSomewhere([])).toEqual([]);
  expect(fromSomewhere([1, 2, 3]).sort()).toEqual([1, 2, 3]);
});
