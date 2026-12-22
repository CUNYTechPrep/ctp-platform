import { describe, expect, it } from "vitest";

import { formatLiteral, formatLogArguments, formatValue } from "./format";

describe("formatValue", () => {
  it.each([
    [null, "null"],
    [undefined, "undefined"],
    [-0, "-0"],
    [3n, "3n"],
    ["it's", `"it's"`],
    [[1, "a", [true]], `[1, "a", [true]]`],
    [{ a: 1, "b c": null }, `{ a: 1, "b c": null }`],
    [{}, "{}"],
    [new Map([["mug", 2]]), `Map(1) {"mug" => 2}`],
    [new Set([1, 2]), "Set(2) {1, 2}"],
    [new TypeError("no"), "TypeError: no"],
    [Object.create(null), "{}"],
  ])("shows %o", (value, text) => {
    expect(formatValue(value)).toBe(text);
  });

  it("names a class and a function", () => {
    class Item {
      price = 5;
    }
    expect(formatValue(new Item())).toBe("Item { price: 5 }");
    expect(formatValue(function add() {})).toBe("[Function: add]");
  });

  it("survives a circle, a getter that throws, and a huge value", () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(formatValue(loop)).toBe("{ self: [Circular] }");
    expect(formatValue({ get bad() { throw new Error("x"); } })).toBe("[value could not be shown]");
    expect(formatValue(Array.from({ length: 1e6 }, (_, i) => i)).length).toBeLessThan(2_100);
    expect(formatValue("x".repeat(1e6)).length).toBeLessThan(2_100);
  });

  it("stops early on a small value that repeats itself a million million times", () => {
    let value: unknown = {};
    for (let i = 0; i < 6; i += 1) value = Array(100).fill(value);
    const from = performance.now();
    expect(formatValue(value).length).toBeLessThan(2_100);
    expect(formatValue(new Map([[value, new Set([value])]])).length).toBeLessThan(2_100);
    expect(performance.now() - from).toBeLessThan(500);
  });
});

describe("formatLogArguments", () => {
  it("prints strings bare and joins with spaces", () => {
    expect(formatLogArguments(["total", 3, { a: "b" }])).toBe(`total 3 { a: "b" }`);
  });
});

describe("formatLiteral", () => {
  it("writes a value the way each language does", () => {
    const value = { names: ["Ana"], gone: null, ok: true };
    expect(formatLiteral(value, "python")).toBe(`{"names": ["Ana"], "gone": None, "ok": True}`);
    expect(formatLiteral(value, "typescript")).toBe(`{ names: ["Ana"], gone: null, ok: true }`);
  });
});
