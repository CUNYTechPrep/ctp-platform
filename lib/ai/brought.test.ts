import { describe, expect, it } from "vitest";

import { addressProblem, asksAgain, fromSomewhere, isBroughtModel, nameForModel, newShortSchema, offersSchema, plainAddress, providerModelSchema, readTokens, shortSchema, usedInWords } from "./brought";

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

it("starts somewhere else in a list, and has all of it", () => {
  expect([0, 1, 3].map((start) => fromSomewhere(["a", "b", "c", "d"], start).join(""))).toEqual(["abcd", "bcda", "dabc"]);
  expect(fromSomewhere([])).toEqual([]);
  expect(fromSomewhere([1, 2, 3]).sort()).toEqual([1, 2, 3]);
});

describe("an address", () => {
  it("is taken as it is, or says what's wrong", () => {
    for (const address of ["https://llm.example.com", " https://llm.example.com/v1/ "]) expect(addressProblem(address)).toBeNull();
    for (const address of ["", "llm.example.com", "http://llm.example.com", "https://llm example.com", "https://%zz"]) expect(addressProblem(address)).toContain("start with https://");
    for (const address of ["https://name:word@llm.example.com", "https://name@llm.example.com/v1", "https://:word@llm.example.com"]) expect(addressProblem(address)).toContain("user name or a password");
    for (const address of ["https://llm.example.com/v1?a=1", "https://llm.example.com/#a"]) expect(addressProblem(address)).toContain("after a ?");
  });
  it("is the same one with a / behind it", () => {
    expect(plainAddress("https://llm.example.com/v1//", "openai")).toBe("https://llm.example.com/v1");
    expect(plainAddress("https://llm.example.com/v1/", "anthropic")).toBe("https://llm.example.com");
  });
});

describe("whether CTP has to approve it again", () => {
  const before = { format: "openai" as "openai" | "anthropic", address: "https://llm.example.com/v1", extras: { headers: ["x-team"], query: ["api-version"] }, waits: false };
  const next = { known: false, address: before.address, extras: { headers: ["X-Team "], query: ["api-version"] } };
  it.each<[string, Partial<typeof before>, Partial<typeof next>, ReturnType<typeof asksAgain>]>([
    ["with the same names, only the router can tell", {}, {}, "values"],
    ["without extras there's nothing to compare", { extras: { headers: [], query: [] } }, { extras: { headers: [], query: [] } }, null],
    ["another path on the same host", {}, { address: "https://llm.example.com/v2" }, "yes"],
    ["the same address with a / behind it", {}, { address: " https://LLM.example.com/v1/ " }, "values"],
    ["another path in the other format", { format: "anthropic" }, { address: "https://llm.example.com/v2" }, "yes"],
    ["the /v1 that the router adds itself", { format: "anthropic", address: "https://llm.example.com" }, { address: "https://llm.example.com/v1/" }, "values"],
    ["a /v1 less where nobody adds it", {}, { address: "https://llm.example.com" }, "yes"],
    ["one more header", {}, { extras: { headers: ["x-team", "x-route"], query: ["api-version"] } }, "yes"],
    ["one value less in the address", {}, { extras: { headers: ["x-team"], query: [] } }, "yes"],
    ["a value in the address with other capitals", {}, { extras: { headers: ["x-team"], query: ["API-version"] } }, "yes"],
    ["a provider that needs no approval", {}, { known: true, address: "https://api.openai.com/v1" }, null],
    ["one that waits already", { waits: true }, { address: "https://other.example.com" }, null],
  ])("%s", (_what, one, other, asks) => {
    expect(asksAgain({ ...before, ...one }, { ...next, ...other })).toBe(asks);
  });
});
